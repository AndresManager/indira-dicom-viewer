//! Study-related Tauri commands
//!
//! Commands for managing DICOM studies, series, and images.

use crate::dicom;
use crate::state::{AppState, LoadedInstance, LoadedSeries, LoadedStudy};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::State;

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
            slice_location: None,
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
        });
    }

    studies_map
}

/// Open a DICOM folder and scan for DICOM files
#[tauri::command]
pub async fn open_dicom_folder(
    state: State<'_, Arc<AppState>>,
    folder_path: String,
) -> Result<StudyMetadata, String> {
    tracing::info!(path = %folder_path, "Scanning DICOM folder");

    let path = PathBuf::from(&folder_path);
    if !path.exists() || !path.is_dir() {
        return Err(format!("Invalid directory: {}", folder_path));
    }

    let dicom_files = dicom::scan_directory(&path)?;
    if dicom_files.is_empty() {
        return Err("No DICOM files found in folder".to_string());
    }

    tracing::info!(count = dicom_files.len(), "Found DICOM files");

    let studies_map = build_studies(dicom_files, Some(path));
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

    first_result.ok_or_else(|| "No studies found".to_string())
}

/// Open individual DICOM files (not a folder)
#[tauri::command]
pub async fn open_dicom_files(
    state: State<'_, Arc<AppState>>,
    file_paths: Vec<String>,
) -> Result<StudyMetadata, String> {
    tracing::info!(count = file_paths.len(), "Opening individual DICOM files");

    let paths: Vec<PathBuf> = file_paths.iter().map(PathBuf::from).collect();
    let dicom_files = dicom::parse_files(&paths)?;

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
