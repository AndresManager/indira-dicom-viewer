//! Application State
//!
//! Centralized state management for the Tauri application.

use crate::cache::{CacheConfig, CacheManager};
use crate::db::{Database, InstanceRecord, SeriesRecord, StudyRecord};
use crate::prefetch::{PrefetchConfig, PrefetchController, PrefetchRequest};
use dashmap::DashMap;
use parking_lot::RwLock;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::mpsc;

/// Global application state shared across all commands and handlers
pub struct AppState {
    /// Database connection
    pub db: Arc<Database>,
    /// Cache manager for L1/L2/L3 caching
    pub cache: Arc<CacheManager>,
    /// Loaded studies in memory (study_uid -> StudyData)
    pub loaded_studies: RwLock<HashMap<String, LoadedStudy>>,
    /// Decoded pixel data cache (sop_uid -> pixel data) — avoids re-reading DICOM files
    pub pixel_cache: DashMap<String, Arc<crate::dicom::PixelDataResult>>,
    /// Prefetch controller for predictive loading
    pub prefetch: Arc<PrefetchController>,
    /// HTTP server port
    pub http_port: u16,
    /// Application data directory
    pub data_dir: PathBuf,
}

/// A study loaded into memory with all its data
#[derive(Debug, Clone)]
pub struct LoadedStudy {
    pub study_uid: String,
    pub patient_name: Option<String>,
    pub patient_id: Option<String>,
    pub study_date: Option<String>,
    pub study_description: Option<String>,
    pub modalities: Vec<String>,
    pub series: Vec<LoadedSeries>,
    pub source_path: Option<PathBuf>,
}

/// A series within a loaded study
#[derive(Debug, Clone)]
pub struct LoadedSeries {
    pub series_uid: String,
    pub series_number: Option<i32>,
    pub series_description: Option<String>,
    pub modality: String,
    pub instances: Vec<LoadedInstance>,
}

/// An instance (image) within a series
#[derive(Debug, Clone)]
pub struct LoadedInstance {
    pub sop_uid: String,
    pub instance_number: Option<i32>,
    pub slice_location: Option<f64>,
    pub rows: u16,
    pub columns: u16,
    pub bits_allocated: u16,
    pub bits_stored: u16,
    pub pixel_representation: u16,
    pub samples_per_pixel: u16,
    pub photometric_interpretation: String,
    pub window_center: Option<f64>,
    pub window_width: Option<f64>,
    pub rescale_slope: f64,
    pub rescale_intercept: f64,
    pub pixel_spacing: Option<(f64, f64)>,
    pub number_of_frames: u32,
    pub file_path: Option<PathBuf>,
    // MPR-related fields
    /// Image Position Patient [x, y, z] in mm
    pub image_position: Option<[f64; 3]>,
    /// Image Orientation Patient [row_x, row_y, row_z, col_x, col_y, col_z]
    pub image_orientation: Option<[f64; 6]>,
    /// Slice Thickness in mm
    pub slice_thickness: Option<f64>,
}

impl AppState {
    /// Create a new application state.
    /// Returns (state, prefetch_receiver) — the receiver must be spawned with `run_prefetch_consumer`.
    pub fn new(
        data_dir: PathBuf,
        http_port: u16,
    ) -> anyhow::Result<(Self, mpsc::Receiver<PrefetchRequest>)> {
        // Initialize database
        let db_path = data_dir.join("db").join("indira.db");
        let db = Database::new(&db_path)
            .map_err(|e| anyhow::anyhow!("Failed to initialize database: {}", e))?;

        // Initialize cache
        let cache_config = CacheConfig {
            cache_dir: data_dir.join("cache"),
            ..Default::default()
        };
        let cache = CacheManager::new(cache_config);

        // Initialize prefetch controller
        let (prefetch, prefetch_rx) = PrefetchController::new(PrefetchConfig::default());

        Ok((
            Self {
                db: Arc::new(db),
                cache: Arc::new(cache),
                loaded_studies: RwLock::new(HashMap::new()),
                pixel_cache: DashMap::new(),
                prefetch: Arc::new(prefetch),
                http_port,
                data_dir,
            },
            prefetch_rx,
        ))
    }

    /// Load a study into memory
    pub fn load_study(&self, study: LoadedStudy) {
        let mut studies = self.loaded_studies.write();
        studies.insert(study.study_uid.clone(), study);
    }

    /// Get a loaded study
    pub fn get_study(&self, study_uid: &str) -> Option<LoadedStudy> {
        let studies = self.loaded_studies.read();
        studies.get(study_uid).cloned()
    }

    /// Get instance metadata
    pub fn get_instance(&self, sop_uid: &str) -> Option<(LoadedStudy, LoadedSeries, LoadedInstance)> {
        let studies = self.loaded_studies.read();
        for study in studies.values() {
            for series in &study.series {
                for instance in &series.instances {
                    if instance.sop_uid == sop_uid {
                        return Some((study.clone(), series.clone(), instance.clone()));
                    }
                }
            }
        }
        None
    }

    /// List all loaded studies
    pub fn list_studies(&self) -> Vec<LoadedStudy> {
        let studies = self.loaded_studies.read();
        studies.values().cloned().collect()
    }

    /// Persist a loaded study to the SQLite database
    pub fn persist_study(&self, study: &LoadedStudy) {
        let total_instances: usize = study.series.iter().map(|s| s.instances.len()).sum();

        let record = StudyRecord {
            study_instance_uid: study.study_uid.clone(),
            patient_name: study.patient_name.clone(),
            patient_id: study.patient_id.clone(),
            study_date: study.study_date.clone(),
            study_time: None,
            study_description: study.study_description.clone(),
            accession_number: None,
            modalities_in_study: Some(study.modalities.join(",")),
            num_series: study.series.len() as i32,
            num_instances: total_instances as i32,
            source_pacs: None,
        };

        if let Err(e) = self.db.insert_study(&record) {
            tracing::warn!(error = %e, study_uid = %study.study_uid, "Failed to persist study");
            return;
        }

        for series in &study.series {
            let sr = SeriesRecord {
                series_instance_uid: series.series_uid.clone(),
                study_instance_uid: study.study_uid.clone(),
                series_number: series.series_number,
                series_description: series.series_description.clone(),
                modality: series.modality.clone(),
                num_instances: series.instances.len() as i32,
            };
            if let Err(e) = self.db.insert_series(&sr) {
                tracing::warn!(error = %e, "Failed to persist series");
                continue;
            }

            for instance in &series.instances {
                // Convert image_orientation array to comma-separated string for DB storage
                let image_orientation_str = instance.image_orientation.map(|o| {
                    format!("{},{},{},{},{},{}", o[0], o[1], o[2], o[3], o[4], o[5])
                });

                let ir = InstanceRecord {
                    sop_instance_uid: instance.sop_uid.clone(),
                    series_instance_uid: series.series_uid.clone(),
                    study_instance_uid: study.study_uid.clone(),
                    instance_number: instance.instance_number,
                    slice_location: instance.slice_location,
                    rows: instance.rows as i32,
                    columns: instance.columns as i32,
                    bits_allocated: instance.bits_allocated as i32,
                    bits_stored: instance.bits_stored as i32,
                    samples_per_pixel: instance.samples_per_pixel as i32,
                    number_of_frames: instance.number_of_frames as i32,
                    window_center: instance.window_center,
                    window_width: instance.window_width,
                    rescale_slope: instance.rescale_slope,
                    rescale_intercept: instance.rescale_intercept,
                    pixel_spacing_row: instance.pixel_spacing.map(|ps| ps.0),
                    pixel_spacing_col: instance.pixel_spacing.map(|ps| ps.1),
                    // MPR fields
                    image_position_x: instance.image_position.map(|p| p[0]),
                    image_position_y: instance.image_position.map(|p| p[1]),
                    image_position_z: instance.image_position.map(|p| p[2]),
                    image_orientation: image_orientation_str,
                    slice_thickness: instance.slice_thickness,
                    cache_status: "none".to_string(),
                };
                let file_path_str = instance.file_path.as_ref().map(|p| p.to_string_lossy().to_string());
                if let Err(e) = self.db.insert_instance(&ir, &study.study_uid, file_path_str.as_deref()) {
                    tracing::warn!(error = %e, "Failed to persist instance");
                }
            }
        }

        tracing::info!(
            study_uid = %study.study_uid,
            series = study.series.len(),
            instances = total_instances,
            "Study persisted to database"
        );
    }

    /// Restore studies from the database into memory on app startup.
    /// Only restores studies whose source files still exist on disk.
    pub fn restore_studies_from_db(&self) {
        let db_studies = match self.db.get_all_studies(None) {
            Ok(s) => s,
            Err(e) => {
                tracing::warn!(error = %e, "Failed to load studies from database");
                return;
            }
        };

        if db_studies.is_empty() {
            return;
        }

        tracing::info!(count = db_studies.len(), "Restoring studies from database");

        for db_study in &db_studies {
            let db_series = match self.db.get_study_series(&db_study.study_instance_uid) {
                Ok(s) => s,
                Err(_) => continue,
            };

            let mut loaded_series = Vec::new();
            let mut has_valid_files = false;

            for ds in &db_series {
                let db_instances = match self.db.get_series_instances(&ds.series_instance_uid) {
                    Ok(i) => i,
                    Err(_) => continue,
                };

                let mut loaded_instances = Vec::new();
                for di in &db_instances {
                    // Try to find the file via L3 cache or original path
                    let file_path = self.cache.l3_path_if_exists(
                        &db_study.study_instance_uid,
                        &ds.series_instance_uid,
                        &di.sop_instance_uid,
                    );

                    if file_path.is_some() {
                        has_valid_files = true;
                    }

                    // Parse pixel spacing from DB
                    let pixel_spacing = match (di.pixel_spacing_row, di.pixel_spacing_col) {
                        (Some(row), Some(col)) => Some((row, col)),
                        _ => None,
                    };

                    // Parse image position from DB
                    let image_position = match (di.image_position_x, di.image_position_y, di.image_position_z) {
                        (Some(x), Some(y), Some(z)) => Some([x, y, z]),
                        _ => None,
                    };

                    // Parse image orientation from comma-separated string
                    let image_orientation = di.image_orientation.as_ref().and_then(|s| {
                        let parts: Vec<f64> = s.split(',')
                            .filter_map(|p| p.trim().parse().ok())
                            .collect();
                        if parts.len() >= 6 {
                            Some([parts[0], parts[1], parts[2], parts[3], parts[4], parts[5]])
                        } else {
                            None
                        }
                    });

                    loaded_instances.push(LoadedInstance {
                        sop_uid: di.sop_instance_uid.clone(),
                        instance_number: di.instance_number,
                        slice_location: di.slice_location,
                        rows: di.rows as u16,
                        columns: di.columns as u16,
                        bits_allocated: di.bits_allocated as u16,
                        bits_stored: di.bits_stored as u16,
                        pixel_representation: 0,
                        samples_per_pixel: di.samples_per_pixel as u16,
                        photometric_interpretation: "MONOCHROME2".to_string(),
                        window_center: di.window_center,
                        window_width: di.window_width,
                        rescale_slope: di.rescale_slope,
                        rescale_intercept: di.rescale_intercept,
                        pixel_spacing,
                        number_of_frames: di.number_of_frames as u32,
                        file_path,
                        // MPR fields
                        image_position,
                        image_orientation,
                        slice_thickness: di.slice_thickness,
                    });
                }

                loaded_series.push(LoadedSeries {
                    series_uid: ds.series_instance_uid.clone(),
                    series_number: ds.series_number,
                    series_description: ds.series_description.clone(),
                    modality: ds.modality.clone(),
                    instances: loaded_instances,
                });
            }

            // Only restore if at least some files are accessible (via L3 cache)
            if !has_valid_files {
                tracing::debug!(
                    study_uid = %db_study.study_instance_uid,
                    "Skipping study restore: no cached files found"
                );
                continue;
            }

            let modalities: Vec<String> = db_study
                .modalities_in_study
                .as_deref()
                .unwrap_or("")
                .split(',')
                .filter(|s| !s.is_empty())
                .map(String::from)
                .collect();

            let loaded_study = LoadedStudy {
                study_uid: db_study.study_instance_uid.clone(),
                patient_name: db_study.patient_name.clone(),
                patient_id: db_study.patient_id.clone(),
                study_date: db_study.study_date.clone(),
                study_description: db_study.study_description.clone(),
                modalities,
                series: loaded_series,
                source_path: None,
            };

            self.load_study(loaded_study);
            tracing::info!(
                study_uid = %db_study.study_instance_uid,
                "Restored study from database"
            );
        }
    }
}
