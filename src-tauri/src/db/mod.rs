//! Database Module
//!
//! SQLite database for storing study metadata, cache indices,
//! and application state. Uses WAL mode for optimal performance.

pub mod queries;
pub mod schema;

use parking_lot::Mutex;
use rusqlite::{Connection, Result as SqlResult};
use std::path::{Path, PathBuf};
use std::sync::Arc;

pub use queries::*;
pub use schema::SCHEMA_SQL;

/// Thread-safe database connection wrapper
pub struct Database {
    conn: Arc<Mutex<Connection>>,
    path: PathBuf,
}

impl Database {
    /// Create a new database connection
    pub fn new(db_path: &Path) -> SqlResult<Self> {
        tracing::info!(path = %db_path.display(), "Opening database");

        // Ensure parent directory exists
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| {
                rusqlite::Error::InvalidPath(PathBuf::from(format!(
                    "Failed to create db directory: {}",
                    e
                )))
            })?;
        }

        let conn = Connection::open(db_path)?;

        // Run schema creation
        conn.execute_batch(SCHEMA_SQL)?;

        tracing::info!("Database initialized with WAL mode");

        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
            path: db_path.to_path_buf(),
        })
    }

    /// Create an in-memory database (for testing)
    pub fn in_memory() -> SqlResult<Self> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch(SCHEMA_SQL)?;

        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
            path: PathBuf::from(":memory:"),
        })
    }

    /// Get a reference to the connection for queries
    pub fn conn(&self) -> parking_lot::MutexGuard<'_, Connection> {
        self.conn.lock()
    }

    /// Get the database path
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Execute a transaction
    pub fn transaction<F, T>(&self, f: F) -> SqlResult<T>
    where
        F: FnOnce(&Connection) -> SqlResult<T>,
    {
        let conn = self.conn.lock();
        let tx = conn.unchecked_transaction()?;
        let result = f(&conn)?;
        tx.commit()?;
        Ok(result)
    }

    // ════════════════════════════════════════════════════════════════════════════
    // STUDY OPERATIONS
    // ════════════════════════════════════════════════════════════════════════════

    pub fn get_all_studies(&self, limit: Option<i32>) -> SqlResult<Vec<StudyRecord>> {
        queries::get_all_studies(&self.conn(), limit)
    }

    pub fn search_studies(&self, filter: &StudyFilter) -> SqlResult<Vec<StudyRecord>> {
        queries::search_studies(&self.conn(), filter)
    }

    pub fn get_study(&self, study_uid: &str) -> SqlResult<Option<StudyRecord>> {
        queries::get_study(&self.conn(), study_uid)
    }

    pub fn insert_study(&self, study: &StudyRecord) -> SqlResult<()> {
        queries::insert_study(&self.conn(), study)
    }

    pub fn update_study_access_time(&self, study_uid: &str) -> SqlResult<()> {
        queries::update_study_access_time(&self.conn(), study_uid)
    }

    // ════════════════════════════════════════════════════════════════════════════
    // SERIES OPERATIONS
    // ════════════════════════════════════════════════════════════════════════════

    pub fn get_study_series(&self, study_uid: &str) -> SqlResult<Vec<SeriesRecord>> {
        queries::get_study_series(&self.conn(), study_uid)
    }

    pub fn insert_series(&self, series: &SeriesRecord) -> SqlResult<()> {
        queries::insert_series(&self.conn(), series)
    }

    // ════════════════════════════════════════════════════════════════════════════
    // INSTANCE OPERATIONS
    // ════════════════════════════════════════════════════════════════════════════

    pub fn get_series_instances(&self, series_uid: &str) -> SqlResult<Vec<InstanceRecord>> {
        queries::get_series_instances(&self.conn(), series_uid)
    }

    pub fn get_instance(&self, sop_uid: &str) -> SqlResult<Option<InstanceRecord>> {
        queries::get_instance(&self.conn(), sop_uid)
    }

    pub fn insert_instance(
        &self,
        inst: &InstanceRecord,
        study_uid: &str,
        original_file_path: Option<&str>,
    ) -> SqlResult<()> {
        queries::insert_instance(&self.conn(), inst, study_uid, original_file_path)
    }

    pub fn update_instance_cache_status(
        &self,
        sop_uid: &str,
        status: &str,
        l2_path: Option<&str>,
        l3_path: Option<&str>,
    ) -> SqlResult<()> {
        queries::update_instance_cache_status(&self.conn(), sop_uid, status, l2_path, l3_path)
    }

    // ════════════════════════════════════════════════════════════════════════════
    // CACHE OPERATIONS
    // ════════════════════════════════════════════════════════════════════════════

    pub fn get_cache_stats(&self) -> SqlResult<CacheStatsRecord> {
        queries::get_cache_stats(&self.conn())
    }
}

impl Clone for Database {
    fn clone(&self) -> Self {
        Self {
            conn: Arc::clone(&self.conn),
            path: self.path.clone(),
        }
    }
}

/// Get the default database path
pub fn default_db_path() -> PathBuf {
    dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Indira")
        .join("db")
        .join("indira.db")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_in_memory_database() {
        let db = Database::in_memory().unwrap();

        // Insert a study
        let study = StudyRecord {
            study_instance_uid: "1.2.3.4.5".to_string(),
            patient_name: Some("Test Patient".to_string()),
            patient_id: Some("12345".to_string()),
            study_date: Some("20240101".to_string()),
            study_time: None,
            study_description: Some("Test Study".to_string()),
            accession_number: None,
            modalities_in_study: Some("CT".to_string()),
            num_series: 1,
            num_instances: 100,
            source_pacs: None,
        };

        db.insert_study(&study).unwrap();

        // Retrieve the study
        let retrieved = db.get_study("1.2.3.4.5").unwrap();
        assert!(retrieved.is_some());
        assert_eq!(retrieved.unwrap().patient_name, Some("Test Patient".to_string()));
    }

    #[test]
    fn test_search_studies() {
        let db = Database::in_memory().unwrap();

        // Insert test studies
        for i in 1..=5 {
            let study = StudyRecord {
                study_instance_uid: format!("1.2.3.4.{}", i),
                patient_name: Some(format!("Patient {}", i)),
                patient_id: Some(format!("P{:03}", i)),
                study_date: Some(format!("2024010{}", i)),
                study_time: None,
                study_description: None,
                accession_number: None,
                modalities_in_study: Some(if i % 2 == 0 { "MR" } else { "CT" }.to_string()),
                num_series: 1,
                num_instances: 10,
                source_pacs: None,
            };
            db.insert_study(&study).unwrap();
        }

        // Search by modality
        let filter = StudyFilter {
            modality: Some("CT".to_string()),
            ..Default::default()
        };
        let results = db.search_studies(&filter).unwrap();
        assert_eq!(results.len(), 3); // 1, 3, 5 are CT
    }
}
