//! Database Schema Definitions
//!
//! SQL schema for Indira DICOM Viewer database.
//! Optimized for fast lookup and caching operations.

/// SQL to create all tables with proper indices
pub const SCHEMA_SQL: &str = r#"
-- ═══════════════════════════════════════════════════════════════════════════════
-- PERFORMANCE PRAGMAS
-- ═══════════════════════════════════════════════════════════════════════════════
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA cache_size = -64000;
PRAGMA temp_store = MEMORY;
PRAGMA mmap_size = 268435456;
PRAGMA foreign_keys = ON;

-- ═══════════════════════════════════════════════════════════════════════════════
-- STUDIES TABLE
-- ═══════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS studies (
    study_instance_uid TEXT PRIMARY KEY,
    patient_name TEXT,
    patient_id TEXT,
    patient_birth_date TEXT,
    patient_sex TEXT,
    study_date TEXT,
    study_time TEXT,
    study_description TEXT,
    accession_number TEXT,
    referring_physician TEXT,
    modalities_in_study TEXT,
    num_series INTEGER DEFAULT 0,
    num_instances INTEGER DEFAULT 0,
    source_pacs TEXT,
    source_path TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    last_accessed_at TEXT DEFAULT (datetime('now'))
);

-- ═══════════════════════════════════════════════════════════════════════════════
-- SERIES TABLE
-- ═══════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS series (
    series_instance_uid TEXT PRIMARY KEY,
    study_instance_uid TEXT NOT NULL,
    series_number INTEGER,
    series_description TEXT,
    modality TEXT NOT NULL,
    body_part_examined TEXT,
    num_instances INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (study_instance_uid) REFERENCES studies(study_instance_uid) ON DELETE CASCADE
);

-- ═══════════════════════════════════════════════════════════════════════════════
-- INSTANCES (IMAGES) TABLE
-- ═══════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS instances (
    sop_instance_uid TEXT PRIMARY KEY,
    series_instance_uid TEXT NOT NULL,
    study_instance_uid TEXT NOT NULL,
    sop_class_uid TEXT,
    instance_number INTEGER,
    slice_location REAL,
    slice_thickness REAL,
    rows INTEGER NOT NULL,
    columns INTEGER NOT NULL,
    bits_allocated INTEGER NOT NULL,
    bits_stored INTEGER,
    high_bit INTEGER,
    pixel_representation INTEGER,
    samples_per_pixel INTEGER DEFAULT 1,
    photometric_interpretation TEXT,
    transfer_syntax_uid TEXT,

    -- Window/Level defaults
    window_center REAL,
    window_width REAL,
    rescale_slope REAL DEFAULT 1.0,
    rescale_intercept REAL DEFAULT 0.0,

    -- Pixel spacing
    pixel_spacing_row REAL,
    pixel_spacing_col REAL,

    -- Position/Orientation (for MPR)
    image_position_x REAL,
    image_position_y REAL,
    image_position_z REAL,
    image_orientation TEXT,

    -- Cache status
    cache_status TEXT CHECK(cache_status IN ('none', 'l3_original', 'l2_decoded', 'l1_memory')) DEFAULT 'none',
    cache_l2_path TEXT,
    cache_l3_path TEXT,
    cache_size_bytes INTEGER,
    decoded_at TEXT,

    -- Original file info
    original_file_path TEXT,
    original_file_size INTEGER,

    created_at TEXT DEFAULT (datetime('now')),
    last_accessed_at TEXT DEFAULT (datetime('now')),

    FOREIGN KEY (series_instance_uid) REFERENCES series(series_instance_uid) ON DELETE CASCADE,
    FOREIGN KEY (study_instance_uid) REFERENCES studies(study_instance_uid) ON DELETE CASCADE
);

-- ═══════════════════════════════════════════════════════════════════════════════
-- ACCESS LOG (for analytics and smart prefetch)
-- ═══════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS access_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    study_instance_uid TEXT NOT NULL,
    series_instance_uid TEXT,
    sop_instance_uid TEXT,
    action TEXT CHECK(action IN ('open', 'scroll', 'close', 'prefetch', 'cache_hit', 'cache_miss')),
    cache_hit_level TEXT CHECK(cache_hit_level IN ('l1', 'l2', 'l3', 'network', NULL)),
    duration_ms INTEGER,
    timestamp TEXT DEFAULT (datetime('now'))
);

-- ═══════════════════════════════════════════════════════════════════════════════
-- CACHE STATISTICS
-- ═══════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS cache_stats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    total_size_bytes INTEGER,
    l1_size_bytes INTEGER,
    l2_size_bytes INTEGER,
    l3_size_bytes INTEGER,
    l1_entries INTEGER,
    l2_entries INTEGER,
    l3_entries INTEGER,
    hit_rate_l1 REAL,
    hit_rate_l2 REAL,
    hit_rate_l3 REAL,
    recorded_at TEXT DEFAULT (datetime('now'))
);

-- ═══════════════════════════════════════════════════════════════════════════════
-- PREFETCH QUEUE
-- ═══════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS prefetch_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    study_instance_uid TEXT NOT NULL,
    series_instance_uid TEXT,
    sop_instance_uid TEXT,
    priority INTEGER DEFAULT 5,
    status TEXT CHECK(status IN ('pending', 'downloading', 'decoding', 'completed', 'failed', 'cancelled')) DEFAULT 'pending',
    retry_count INTEGER DEFAULT 0,
    error_message TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    started_at TEXT,
    completed_at TEXT
);

-- ═══════════════════════════════════════════════════════════════════════════════
-- PACS SERVERS
-- ═══════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS pacs_servers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    base_url TEXT NOT NULL,
    server_type TEXT CHECK(server_type IN ('dicomweb', 'dimse', 'local')) DEFAULT 'dicomweb',
    auth_type TEXT CHECK(auth_type IN ('none', 'basic', 'oauth2', 'certificate')),
    username TEXT,
    is_default INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    last_connected_at TEXT
);

-- ═══════════════════════════════════════════════════════════════════════════════
-- INDICES FOR FAST LOOKUPS
-- ═══════════════════════════════════════════════════════════════════════════════

-- Studies indices
CREATE INDEX IF NOT EXISTS idx_studies_patient_name ON studies(patient_name);
CREATE INDEX IF NOT EXISTS idx_studies_patient_id ON studies(patient_id);
CREATE INDEX IF NOT EXISTS idx_studies_study_date ON studies(study_date DESC);
CREATE INDEX IF NOT EXISTS idx_studies_modalities ON studies(modalities_in_study);
CREATE INDEX IF NOT EXISTS idx_studies_last_accessed ON studies(last_accessed_at DESC);
CREATE INDEX IF NOT EXISTS idx_studies_accession ON studies(accession_number);

-- Series indices
CREATE INDEX IF NOT EXISTS idx_series_study ON series(study_instance_uid);
CREATE INDEX IF NOT EXISTS idx_series_modality ON series(modality);

-- Instances indices
CREATE INDEX IF NOT EXISTS idx_instances_series ON instances(series_instance_uid);
CREATE INDEX IF NOT EXISTS idx_instances_study ON instances(study_instance_uid);
CREATE INDEX IF NOT EXISTS idx_instances_cache_status ON instances(cache_status);
CREATE INDEX IF NOT EXISTS idx_instances_last_accessed ON instances(last_accessed_at DESC);
CREATE INDEX IF NOT EXISTS idx_instances_slice_location ON instances(series_instance_uid, slice_location);
CREATE INDEX IF NOT EXISTS idx_instances_instance_number ON instances(series_instance_uid, instance_number);

-- Access log indices
CREATE INDEX IF NOT EXISTS idx_access_log_study ON access_log(study_instance_uid);
CREATE INDEX IF NOT EXISTS idx_access_log_timestamp ON access_log(timestamp DESC);

-- Prefetch queue indices
CREATE INDEX IF NOT EXISTS idx_prefetch_priority ON prefetch_queue(priority ASC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_prefetch_status ON prefetch_queue(status);
"#;

/// Schema version for migration tracking
pub const SCHEMA_VERSION: i32 = 1;
