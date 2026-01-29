//! Study-related Tauri commands
//!
//! Commands for managing DICOM studies, series, and images.

use crate::dicom;
use crate::state::{AppState, LoadedInstance, LoadedSeries, LoadedStudy};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use tauri::{AppHandle, Emitter, State};

/// Progress event payload for study loading
/// Emitted via Tauri events during long operations
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyLoadProgress {
    pub phase: String,        // "scanning", "building", "caching", "complete"
    pub current: usize,
    pub total: usize,
    pub percent: f32,
    pub message: String,
}

/// Study metadata returned to frontend
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyMetadata {
    pub study_instance_uid: String,
    pub patient_name: Option<String>,
    pub patient_id: Option<String>,
    pub study_date: Option<String>,
    pub study_description: Option<String>,
    pub modalities: Vec<String>,
    pub series_count: usize,
    pub instance_count: usize,
    pub total_size_bytes: u64,
}

/// Calculate total file size for a loaded study
fn calc_study_size(study: &LoadedStudy) -> u64 {
    study
        .series
        .iter()
        .flat_map(|s| &s.instances)
        .filter_map(|i| i.file_path.as_ref())
        .filter_map(|p| std::fs::metadata(p).ok())
        .map(|m| m.len())
        .sum()
}

/// Build StudyMetadata from a LoadedStudy
fn study_to_metadata(study: &LoadedStudy) -> StudyMetadata {
    StudyMetadata {
        study_instance_uid: study.study_uid.clone(),
        patient_name: study.patient_name.clone(),
        patient_id: study.patient_id.clone(),
        study_date: study.study_date.clone(),
        study_description: study.study_description.clone(),
        modalities: study.modalities.clone(),
        series_count: study.series.len(),
        instance_count: study.series.iter().map(|s| s.instances.len()).sum(),
        total_size_bytes: calc_study_size(study),
    }
}

/// Series metadata
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeriesMetadata {
    pub series_instance_uid: String,
    pub series_number: Option<i32>,
    pub series_description: Option<String>,
    pub modality: String,
    pub instance_count: usize,
    pub first_instance_uid: Option<String>,
}

/// Instance metadata
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceMetadata {
    pub sop_instance_uid: String,
    pub instance_number: Option<i32>,
    pub rows: u16,
    pub columns: u16,
    pub number_of_frames: u32,
    pub window_center: Option<f64>,
    pub window_width: Option<f64>,
    pub bits_stored: u16,
    pub pixel_spacing: Option<(f64, f64)>,
    // MPR fields
    pub slice_location: Option<f64>,
    pub slice_thickness: Option<f64>,
    pub image_position: Option<[f64; 3]>,
    pub image_orientation: Option<[f64; 6]>,
}

/// Get study metadata by Study Instance UID
#[tauri::command]
pub async fn get_study_metadata(
    state: State<'_, Arc<AppState>>,
    study_uid: String,
) -> Result<StudyMetadata, String> {
    tracing::info!(study_uid = %study_uid, "Fetching study metadata");

    if let Some(study) = state.get_study(&study_uid) {
        return Ok(study_to_metadata(&study));
    }

    Err(format!("Study not found: {}", study_uid))
}

/// Get all series for a study
#[tauri::command]
pub async fn get_study_series(
    state: State<'_, Arc<AppState>>,
    study_uid: String,
) -> Result<Vec<SeriesMetadata>, String> {
    tracing::info!(study_uid = %study_uid, "Fetching study series");

    if let Some(study) = state.get_study(&study_uid) {
        let series: Vec<SeriesMetadata> = study
            .series
            .iter()
            .map(|s| SeriesMetadata {
                series_instance_uid: s.series_uid.clone(),
                series_number: s.series_number,
                series_description: s.series_description.clone(),
                modality: s.modality.clone(),
                instance_count: s.instances.len(),
                first_instance_uid: s.instances.first().map(|i| i.sop_uid.clone()),
            })
            .collect();
        return Ok(series);
    }

    Ok(vec![])
}

/// Get all instances for a series
#[tauri::command]
pub async fn get_series_instances(
    state: State<'_, Arc<AppState>>,
    series_uid: String,
) -> Result<Vec<InstanceMetadata>, String> {
    tracing::info!(series_uid = %series_uid, "Fetching series instances");

    let studies = state.loaded_studies.read();
    for study in studies.values() {
        for series in &study.series {
            if series.series_uid == series_uid {
                let instances: Vec<InstanceMetadata> = series
                    .instances
                    .iter()
                    .map(|i| InstanceMetadata {
                        sop_instance_uid: i.sop_uid.clone(),
                        instance_number: i.instance_number,
                        rows: i.rows,
                        columns: i.columns,
                        number_of_frames: i.number_of_frames,
                        window_center: i.window_center,
                        window_width: i.window_width,
                        bits_stored: i.bits_stored,
                        pixel_spacing: i.pixel_spacing,
                        // MPR fields
                        slice_location: i.slice_location,
                        slice_thickness: i.slice_thickness,
                        image_position: i.image_position,
                        image_orientation: i.image_orientation,
                    })
                    .collect();
                return Ok(instances);
            }
        }
    }

    Ok(vec![])
}

/// Open a local DICOM folder (legacy)
#[tauri::command]
pub async fn open_local_folder(folder_path: String) -> Result<StudyMetadata, String> {
    tracing::info!(path = %folder_path, "Opening local DICOM folder");
    let path = std::path::Path::new(&folder_path);
    if !path.exists() || !path.is_dir() {
        return Err(format!("Invalid path: {}", folder_path));
    }
    Err("Use open_dicom_folder instead".to_string())
}

/// Build studies from parsed DICOM metadata
fn build_studies(
    dicom_files: Vec<dicom::DicomMetadata>,
    source_path: Option<PathBuf>,
) -> HashMap<String, LoadedStudy> {
    let mut studies_map: HashMap<String, LoadedStudy> = HashMap::new();

    for meta in dicom_files {
        let study = studies_map
            .entry(meta.study_instance_uid.clone())
            .or_insert_with(|| LoadedStudy {
                study_uid: meta.study_instance_uid.clone(),
                patient_name: meta.patient_name.clone(),
                patient_id: meta.patient_id.clone(),
                study_date: meta.study_date.clone(),
                study_description: None,
                modalities: vec![],
                series: vec![],
                source_path: source_path.clone(),
            });

        let series_idx = study
            .series
            .iter()
            .position(|s| s.series_uid == meta.series_instance_uid);

        let series = if let Some(idx) = series_idx {
            &mut study.series[idx]
        } else {
            let modality = meta.modality.clone().unwrap_or_default();
            if !study.modalities.contains(&modality) {
                study.modalities.push(modality.clone());
            }
            study.series.push(LoadedSeries {
                series_uid: meta.series_instance_uid.clone(),
                series_number: None,
                series_description: meta.series_description.clone(),
                modality,
                instances: vec![],
            });
            study.series.last_mut().unwrap()
        };

        series.instances.push(LoadedInstance {
            sop_uid: meta.sop_instance_uid.clone(),
            instance_number: meta.instance_number,
            slice_location: meta.slice_location,
            rows: meta.rows,
            columns: meta.columns,
            bits_allocated: meta.bits_allocated,
            bits_stored: meta.bits_stored,
            pixel_representation: meta.pixel_representation,
            samples_per_pixel: meta.samples_per_pixel,
            photometric_interpretation: meta.photometric_interpretation.clone(),
            window_center: meta.window_center,
            window_width: meta.window_width,
            rescale_slope: meta.rescale_slope,
            rescale_intercept: meta.rescale_intercept,
            pixel_spacing: meta.pixel_spacing,
            number_of_frames: meta.number_of_frames,
            file_path: Some(meta.file_path.clone()),
            // MPR fields
            image_position: meta.image_position,
            image_orientation: meta.image_orientation,
            slice_thickness: meta.slice_thickness,
        });
    }

    studies_map
}

/// Open a DICOM folder and scan for DICOM files (with progress events)
#[tauri::command]
pub async fn open_dicom_folder(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    folder_path: String,
) -> Result<StudyMetadata, String> {
    tracing::info!(path = %folder_path, "Scanning DICOM folder (parallel)");

    let path = PathBuf::from(&folder_path);
    if !path.exists() || !path.is_dir() {
        return Err(format!("Invalid directory: {}", folder_path));
    }

    // Emit start event
    let _ = app.emit("study-load-progress", &StudyLoadProgress {
        phase: "scanning".to_string(),
        current: 0,
        total: 0,
        percent: 0.0,
        message: "Starting DICOM scan...".to_string(),
    });

    // Create progress callback that emits Tauri events
    let app_handle = app.clone();
    let last_emitted = Arc::new(AtomicUsize::new(0));
    let last_emitted_clone = last_emitted.clone();

    let progress_callback: dicom::ScanProgressFn = Box::new(move |current, total| {
        // Only emit every 5 files to avoid flooding (or on first/last)
        let last = last_emitted_clone.load(Ordering::Relaxed);
        if current == 1 || current == total || current >= last + 5 {
            last_emitted_clone.store(current, Ordering::Relaxed);
            let percent = (current as f32 / total as f32) * 100.0;
            let progress = StudyLoadProgress {
                phase: "scanning".to_string(),
                current,
                total,
                percent,
                message: format!("Scanning file {} of {}", current, total),
            };
            let _ = app_handle.emit("study-load-progress", &progress);
        }
    });

    // Use parallel scanning with progress (blocking task for CPU-bound work)
    let dicom_files = tokio::task::spawn_blocking(move || {
        dicom::scan_directory_with_progress(&path, Some(progress_callback))
    })
    .await
    .map_err(|e| format!("Scan task failed: {}", e))??;

    if dicom_files.is_empty() {
        return Err("No DICOM files found in folder".to_string());
    }

    tracing::info!(count = dicom_files.len(), "Found DICOM files (parallel scan complete)");

    // Emit building phase
    let _ = app.emit("study-load-progress", &StudyLoadProgress {
        phase: "building".to_string(),
        current: dicom_files.len(),
        total: dicom_files.len(),
        percent: 75.0,
        message: format!("Building study from {} files...", dicom_files.len()),
    });

    let source_path = PathBuf::from(&folder_path);
    let studies_map = build_studies(dicom_files, Some(source_path));
    let mut first_result: Option<StudyMetadata> = None;

    for (study_uid, study) in studies_map {
        let result = study_to_metadata(&study);

        tracing::info!(
            study_uid = %study_uid,
            series_count = result.series_count,
            instance_count = result.instance_count,
            "Study loaded"
        );

        if first_result.is_none() {
            first_result = Some(result);
        }

        // Copy original DICOM files to L3 cache in background
        let cache = state.cache.clone();
        let study_clone = study.clone();
        let app_for_cache = app.clone();
        std::thread::spawn(move || {
            let total_instances: usize = study_clone.series.iter().map(|s| s.instances.len()).sum();
            let mut copied = 0usize;

            for series in &study_clone.series {
                for instance in &series.instances {
                    if let Some(ref fp) = instance.file_path {
                        cache.store_l3(
                            &study_clone.study_uid,
                            &series.series_uid,
                            &instance.sop_uid,
                            fp,
                        );
                        copied += 1;

                        // Emit caching progress every 10 files
                        if copied % 10 == 0 || copied == total_instances {
                            let _ = app_for_cache.emit("study-load-progress", &StudyLoadProgress {
                                phase: "caching".to_string(),
                                current: copied,
                                total: total_instances,
                                percent: 75.0 + (copied as f32 / total_instances as f32) * 25.0,
                                message: format!("Caching {} of {} files...", copied, total_instances),
                            });
                        }
                    }
                }
            }

            tracing::info!(
                study_uid = %study_clone.study_uid,
                "L3 background copy complete"
            );
        });

        // Persist to SQLite for cross-session restoration
        state.persist_study(&study);
        state.load_study(study);
    }

    // Emit completion
    let _ = app.emit("study-load-progress", &StudyLoadProgress {
        phase: "complete".to_string(),
        current: 100,
        total: 100,
        percent: 100.0,
        message: "Study loaded successfully".to_string(),
    });

    first_result.ok_or_else(|| "No studies found".to_string())
}

/// Open individual DICOM files (not a folder) - uses parallel parsing
#[tauri::command]
pub async fn open_dicom_files(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    file_paths: Vec<String>,
) -> Result<StudyMetadata, String> {
    tracing::info!(count = file_paths.len(), "Opening individual DICOM files (parallel)");

    // Emit start event
    let _ = app.emit("study-load-progress", &StudyLoadProgress {
        phase: "scanning".to_string(),
        current: 0,
        total: file_paths.len(),
        percent: 0.0,
        message: format!("Parsing {} files...", file_paths.len()),
    });

    let paths: Vec<PathBuf> = file_paths.iter().map(PathBuf::from).collect();

    // Create progress callback
    let app_handle = app.clone();
    let last_emitted = Arc::new(AtomicUsize::new(0));
    let last_emitted_clone = last_emitted.clone();

    let progress_callback: dicom::ScanProgressFn = Box::new(move |current, total| {
        let last = last_emitted_clone.load(Ordering::Relaxed);
        if current == 1 || current == total || current >= last + 5 {
            last_emitted_clone.store(current, Ordering::Relaxed);
            let percent = (current as f32 / total as f32) * 100.0;
            let progress = StudyLoadProgress {
                phase: "scanning".to_string(),
                current,
                total,
                percent,
                message: format!("Parsing file {} of {}", current, total),
            };
            let _ = app_handle.emit("study-load-progress", &progress);
        }
    });

    // Use parallel parsing with progress
    let dicom_files = tokio::task::spawn_blocking(move || {
        dicom::parse_files_with_progress(&paths, Some(progress_callback))
    })
    .await
    .map_err(|e| format!("Parse task failed: {}", e))??;

    if dicom_files.is_empty() {
        return Err("No valid DICOM files found".to_string());
    }

    let studies_map = build_studies(dicom_files, None);
    let mut first_result: Option<StudyMetadata> = None;

    for (study_uid, study) in studies_map {
        let result = study_to_metadata(&study);

        tracing::info!(study_uid = %study_uid, "Study loaded from files");

        if first_result.is_none() {
            first_result = Some(result);
        }

        // Copy original DICOM files to L3 cache in background
        let cache = state.cache.clone();
        let study_clone = study.clone();
        std::thread::spawn(move || {
            for series in &study_clone.series {
                for instance in &series.instances {
                    if let Some(ref fp) = instance.file_path {
                        cache.store_l3(
                            &study_clone.study_uid,
                            &series.series_uid,
                            &instance.sop_uid,
                            fp,
                        );
                    }
                }
            }
            tracing::info!(
                study_uid = %study_clone.study_uid,
                "L3 background copy complete"
            );
        });

        // Persist to SQLite for cross-session restoration
        state.persist_study(&study);
        state.load_study(study);
    }

    // Emit completion
    let _ = app.emit("study-load-progress", &StudyLoadProgress {
        phase: "complete".to_string(),
        current: 100,
        total: 100,
        percent: 100.0,
        message: "Files loaded successfully".to_string(),
    });

    first_result.ok_or_else(|| "No studies found in files".to_string())
}

/// Get all loaded studies
#[tauri::command]
pub async fn get_loaded_studies(state: State<'_, Arc<AppState>>) -> Result<Vec<StudyMetadata>, String> {
    let studies = state.list_studies();
    let result: Vec<StudyMetadata> = studies.iter().map(study_to_metadata).collect();
    Ok(result)
}

/// Get HTTP server port
#[tauri::command]
pub fn get_http_port(state: State<'_, Arc<AppState>>) -> u16 {
    state.http_port
}

/// Update the prefetch sliding window.
/// Called from frontend when the user navigates within a series.
#[tauri::command]
pub async fn update_prefetch_window(
    state: State<'_, Arc<AppState>>,
    all_sop_uids: Vec<String>,
    current_index: usize,
) -> Result<(), String> {
    state
        .prefetch
        .update_window(current_index, &all_sop_uids)
        .await;
    Ok(())
}

/// Trigger batch prefetch when user selects a series
/// Queues all images in the series for background prefetching
#[tauri::command]
pub async fn prefetch_series(
    state: State<'_, Arc<AppState>>,
    series_uid: String,
) -> Result<usize, String> {
    tracing::info!(series_uid = %series_uid, "Starting batch series prefetch");

    // Collect SOP UIDs while holding the lock, then release it
    let sop_uids: Option<Vec<String>> = {
        let studies = state.loaded_studies.read();
        let mut result = None;
        for study in studies.values() {
            for series in &study.series {
                if series.series_uid == series_uid {
                    result = Some(
                        series.instances
                            .iter()
                            .map(|i| i.sop_uid.clone())
                            .collect()
                    );
                    break;
                }
            }
            if result.is_some() {
                break;
            }
        }
        result
    }; // Lock released here

    // Now process outside the lock
    if let Some(sop_uids) = sop_uids {
        let count = sop_uids.len();

        // Queue all images with appropriate priorities
        for (idx, sop_uid) in sop_uids.iter().enumerate() {
            let priority = if idx < 5 {
                crate::prefetch::Priority::Immediate
            } else if idx < 15 {
                crate::prefetch::Priority::Window
            } else {
                crate::prefetch::Priority::Background
            };
            state.prefetch.request(sop_uid.clone(), priority).await;
        }

        tracing::info!(count = count, "Queued series for prefetch");
        return Ok(count);
    }

    Ok(0)
}

/// Get all DICOM tags for an instance (for tag viewer panel)
#[tauri::command]
pub async fn get_dicom_tags(
    state: State<'_, Arc<AppState>>,
    sop_uid: String,
) -> Result<Vec<dicom::DicomTagEntry>, String> {
    let instance_data = state.get_instance(&sop_uid);
    let (_, _, instance) = match instance_data {
        Some(data) => data,
        None => return Err(format!("Instance not found: {}", sop_uid)),
    };

    let file_path = instance
        .file_path
        .as_ref()
        .ok_or_else(|| "No file path for instance".to_string())?
        .clone();

    tokio::task::spawn_blocking(move || dicom::read_all_tags(&file_path))
        .await
        .map_err(|e| format!("Task failed: {}", e))?
}

/// Export the current image as PNG to a user-chosen path
#[tauri::command]
pub async fn export_image_png(
    state: State<'_, Arc<AppState>>,
    sop_uid: String,
    frame: u32,
    dest_path: String,
) -> Result<String, String> {
    let instance_data = state.get_instance(&sop_uid);
    let (_, _, instance) = match instance_data {
        Some(data) => data,
        None => return Err("Instance not found".to_string()),
    };

    // Verify the instance has a file path (we don't use it directly — the HTTP server handles rendering)
    instance
        .file_path
        .as_ref()
        .ok_or_else(|| "No file path".to_string())?;

    let http_port = state.http_port;
    let url = format!(
        "http://localhost:{}/image/{}/png?frame={}",
        http_port, sop_uid, frame
    );

    // Fetch the rendered PNG from our own HTTP server
    let response = reqwest::get(&url)
        .await
        .map_err(|e| format!("HTTP request failed: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("Server returned {}", response.status()));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("Failed to read response: {}", e))?;

    let dest = PathBuf::from(&dest_path);
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create directory: {}", e))?;
    }

    std::fs::write(&dest, &bytes)
        .map_err(|e| format!("Failed to write file: {}", e))?;

    tracing::info!(path = %dest_path, size = bytes.len(), "Image exported");
    Ok(dest_path)
}
