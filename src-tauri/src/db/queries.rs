//! Database Queries Module
//!
//! Pre-defined queries for common database operations.

use rusqlite::{params, Connection, Result as SqlResult, Row};
use serde::{Deserialize, Serialize};

/// Study metadata structure
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudyRecord {
    pub study_instance_uid: String,
    pub patient_name: Option<String>,
    pub patient_id: Option<String>,
    pub study_date: Option<String>,
    pub study_time: Option<String>,
    pub study_description: Option<String>,
    pub accession_number: Option<String>,
    pub modalities_in_study: Option<String>,
    pub num_series: i32,
    pub num_instances: i32,
    pub source_pacs: Option<String>,
}

/// Series metadata structure
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SeriesRecord {
    pub series_instance_uid: String,
    pub study_instance_uid: String,
    pub series_number: Option<i32>,
    pub series_description: Option<String>,
    pub modality: String,
    pub num_instances: i32,
}

/// Instance (image) metadata structure
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstanceRecord {
    pub sop_instance_uid: String,
    pub series_instance_uid: String,
    pub study_instance_uid: String,
    pub instance_number: Option<i32>,
    pub slice_location: Option<f64>,
    pub rows: i32,
    pub columns: i32,
    pub bits_allocated: i32,
    pub bits_stored: i32,
    pub samples_per_pixel: i32,
    pub number_of_frames: i32,
    pub window_center: Option<f64>,
    pub window_width: Option<f64>,
    pub rescale_slope: f64,
    pub rescale_intercept: f64,
    pub pixel_spacing_row: Option<f64>,
    pub pixel_spacing_col: Option<f64>,
    // MPR fields
    pub image_position_x: Option<f64>,
    pub image_position_y: Option<f64>,
    pub image_position_z: Option<f64>,
    pub image_orientation: Option<String>, // Stored as "rx,ry,rz,cx,cy,cz"
    pub slice_thickness: Option<f64>,
    pub cache_status: String,
}

/// Search filter for studies
#[derive(Debug, Default, Deserialize)]
pub struct StudyFilter {
    pub patient_name: Option<String>,
    pub patient_id: Option<String>,
    pub modality: Option<String>,
    pub date_from: Option<String>,
    pub date_to: Option<String>,
    pub accession_number: Option<String>,
}

// ════════════════════════════════════════════════════════════════════════════════
// STUDY QUERIES
// ════════════════════════════════════════════════════════════════════════════════

pub fn get_all_studies(conn: &Connection, limit: Option<i32>) -> SqlResult<Vec<StudyRecord>> {
    let limit_clause = limit.map(|l| format!(" LIMIT {}", l)).unwrap_or_default();
    let sql = format!(
        "SELECT study_instance_uid, patient_name, patient_id, study_date, study_time,
                study_description, accession_number, modalities_in_study, num_series, num_instances, source_pacs
         FROM studies ORDER BY last_accessed_at DESC{}",
        limit_clause
    );

    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], |row| row_to_study(row))?;

    rows.collect()
}

pub fn search_studies(conn: &Connection, filter: &StudyFilter) -> SqlResult<Vec<StudyRecord>> {
    let mut conditions = Vec::new();
    let mut params_vec: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();

    if let Some(ref name) = filter.patient_name {
        conditions.push("patient_name LIKE ?");
        params_vec.push(Box::new(format!("%{}%", name)));
    }
    if let Some(ref id) = filter.patient_id {
        conditions.push("patient_id LIKE ?");
        params_vec.push(Box::new(format!("%{}%", id)));
    }
    if let Some(ref modality) = filter.modality {
        conditions.push("modalities_in_study LIKE ?");
        params_vec.push(Box::new(format!("%{}%", modality)));
    }
    if let Some(ref date_from) = filter.date_from {
        conditions.push("study_date >= ?");
        params_vec.push(Box::new(date_from.clone()));
    }
    if let Some(ref date_to) = filter.date_to {
        conditions.push("study_date <= ?");
        params_vec.push(Box::new(date_to.clone()));
    }

    let where_clause = if conditions.is_empty() {
        String::new()
    } else {
        format!(" WHERE {}", conditions.join(" AND "))
    };

    let sql = format!(
        "SELECT study_instance_uid, patient_name, patient_id, study_date, study_time,
                study_description, accession_number, modalities_in_study, num_series, num_instances, source_pacs
         FROM studies{} ORDER BY study_date DESC, last_accessed_at DESC LIMIT 100",
        where_clause
    );

    let mut stmt = conn.prepare(&sql)?;
    let params_refs: Vec<&dyn rusqlite::ToSql> = params_vec.iter().map(|p| p.as_ref()).collect();
    let rows = stmt.query_map(params_refs.as_slice(), |row| row_to_study(row))?;

    rows.collect()
}

pub fn get_study(conn: &Connection, study_uid: &str) -> SqlResult<Option<StudyRecord>> {
    let mut stmt = conn.prepare(
        "SELECT study_instance_uid, patient_name, patient_id, study_date, study_time,
                study_description, accession_number, modalities_in_study, num_series, num_instances, source_pacs
         FROM studies WHERE study_instance_uid = ?",
    )?;

    match stmt.query_row([study_uid], |row| row_to_study(row)) {
        Ok(study) => Ok(Some(study)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e),
    }
}

pub fn insert_study(conn: &Connection, study: &StudyRecord) -> SqlResult<()> {
    conn.execute(
        "INSERT OR REPLACE INTO studies
         (study_instance_uid, patient_name, patient_id, study_date, study_time,
          study_description, accession_number, modalities_in_study, num_series, num_instances, source_pacs)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        params![
            study.study_instance_uid,
            study.patient_name,
            study.patient_id,
            study.study_date,
            study.study_time,
            study.study_description,
            study.accession_number,
            study.modalities_in_study,
            study.num_series,
            study.num_instances,
            study.source_pacs,
        ],
    )?;
    Ok(())
}

pub fn update_study_access_time(conn: &Connection, study_uid: &str) -> SqlResult<()> {
    conn.execute(
        "UPDATE studies SET last_accessed_at = datetime('now') WHERE study_instance_uid = ?",
        [study_uid],
    )?;
    Ok(())
}

// ════════════════════════════════════════════════════════════════════════════════
// SERIES QUERIES
// ════════════════════════════════════════════════════════════════════════════════

pub fn get_study_series(conn: &Connection, study_uid: &str) -> SqlResult<Vec<SeriesRecord>> {
    let mut stmt = conn.prepare(
        "SELECT series_instance_uid, study_instance_uid, series_number, series_description, modality, num_instances
         FROM series WHERE study_instance_uid = ? ORDER BY series_number",
    )?;

    let rows = stmt.query_map([study_uid], |row| {
        Ok(SeriesRecord {
            series_instance_uid: row.get(0)?,
            study_instance_uid: row.get(1)?,
            series_number: row.get(2)?,
            series_description: row.get(3)?,
            modality: row.get(4)?,
            num_instances: row.get(5)?,
        })
    })?;

    rows.collect()
}

pub fn insert_series(conn: &Connection, series: &SeriesRecord) -> SqlResult<()> {
    conn.execute(
        "INSERT OR REPLACE INTO series
         (series_instance_uid, study_instance_uid, series_number, series_description, modality, num_instances)
         VALUES (?, ?, ?, ?, ?, ?)",
        params![
            series.series_instance_uid,
            series.study_instance_uid,
            series.series_number,
            series.series_description,
            series.modality,
            series.num_instances,
        ],
    )?;
    Ok(())
}

// ════════════════════════════════════════════════════════════════════════════════
// INSTANCE QUERIES
// ════════════════════════════════════════════════════════════════════════════════

pub fn get_series_instances(conn: &Connection, series_uid: &str) -> SqlResult<Vec<InstanceRecord>> {
    let mut stmt = conn.prepare(
        "SELECT sop_instance_uid, series_instance_uid, study_instance_uid, instance_number,
                slice_location, rows, columns, bits_allocated, bits_stored, samples_per_pixel,
                window_center, window_width, rescale_slope, rescale_intercept,
                pixel_spacing_row, pixel_spacing_col,
                image_position_x, image_position_y, image_position_z,
                image_orientation, slice_thickness, cache_status,
                COALESCE((SELECT COUNT(*) FROM instances i2 WHERE i2.sop_instance_uid = instances.sop_instance_uid), 1) as number_of_frames
         FROM instances WHERE series_instance_uid = ? ORDER BY COALESCE(slice_location, instance_number, 0)",
    )?;

    let rows = stmt.query_map([series_uid], |row| row_to_instance(row))?;
    rows.collect()
}

pub fn get_instance(conn: &Connection, sop_uid: &str) -> SqlResult<Option<InstanceRecord>> {
    let mut stmt = conn.prepare(
        "SELECT sop_instance_uid, series_instance_uid, study_instance_uid, instance_number,
                slice_location, rows, columns, bits_allocated, bits_stored, samples_per_pixel,
                window_center, window_width, rescale_slope, rescale_intercept,
                pixel_spacing_row, pixel_spacing_col,
                image_position_x, image_position_y, image_position_z,
                image_orientation, slice_thickness, cache_status, 1 as number_of_frames
         FROM instances WHERE sop_instance_uid = ?",
    )?;

    match stmt.query_row([sop_uid], |row| row_to_instance(row)) {
        Ok(inst) => Ok(Some(inst)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e),
    }
}

pub fn insert_instance(conn: &Connection, inst: &InstanceRecord, study_uid: &str, original_file_path: Option<&str>) -> SqlResult<()> {
    conn.execute(
        "INSERT OR REPLACE INTO instances
         (sop_instance_uid, series_instance_uid, study_instance_uid, instance_number,
          slice_location, rows, columns, bits_allocated, bits_stored, samples_per_pixel,
          window_center, window_width, rescale_slope, rescale_intercept,
          pixel_spacing_row, pixel_spacing_col,
          image_position_x, image_position_y, image_position_z,
          image_orientation, slice_thickness, cache_status, original_file_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        params![
            inst.sop_instance_uid,
            inst.series_instance_uid,
            study_uid,
            inst.instance_number,
            inst.slice_location,
            inst.rows,
            inst.columns,
            inst.bits_allocated,
            inst.bits_stored,
            inst.samples_per_pixel,
            inst.window_center,
            inst.window_width,
            inst.rescale_slope,
            inst.rescale_intercept,
            inst.pixel_spacing_row,
            inst.pixel_spacing_col,
            inst.image_position_x,
            inst.image_position_y,
            inst.image_position_z,
            inst.image_orientation,
            inst.slice_thickness,
            inst.cache_status,
            original_file_path,
        ],
    )?;
    Ok(())
}

pub fn update_instance_cache_status(
    conn: &Connection,
    sop_uid: &str,
    status: &str,
    l2_path: Option<&str>,
    l3_path: Option<&str>,
) -> SqlResult<()> {
    conn.execute(
        "UPDATE instances SET cache_status = ?, cache_l2_path = ?, cache_l3_path = ?,
         last_accessed_at = datetime('now') WHERE sop_instance_uid = ?",
        params![status, l2_path, l3_path, sop_uid],
    )?;
    Ok(())
}

// ════════════════════════════════════════════════════════════════════════════════
// CACHE QUERIES
// ════════════════════════════════════════════════════════════════════════════════

pub fn get_cache_stats(conn: &Connection) -> SqlResult<CacheStatsRecord> {
    let l1_count: i32 = conn.query_row(
        "SELECT COUNT(*) FROM instances WHERE cache_status = 'l1_memory'",
        [],
        |row| row.get(0),
    )?;
    let l2_count: i32 = conn.query_row(
        "SELECT COUNT(*) FROM instances WHERE cache_status = 'l2_decoded'",
        [],
        |row| row.get(0),
    )?;
    let l3_count: i32 = conn.query_row(
        "SELECT COUNT(*) FROM instances WHERE cache_status = 'l3_original'",
        [],
        |row| row.get(0),
    )?;
    let l2_size: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(cache_size_bytes), 0) FROM instances WHERE cache_status = 'l2_decoded'",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    Ok(CacheStatsRecord {
        l1_entries: l1_count,
        l2_entries: l2_count,
        l3_entries: l3_count,
        l2_size_bytes: l2_size,
        total_entries: l1_count + l2_count + l3_count,
    })
}

#[derive(Debug, Clone, Serialize)]
pub struct CacheStatsRecord {
    pub l1_entries: i32,
    pub l2_entries: i32,
    pub l3_entries: i32,
    pub l2_size_bytes: i64,
    pub total_entries: i32,
}

// ════════════════════════════════════════════════════════════════════════════════
// HELPER FUNCTIONS
// ════════════════════════════════════════════════════════════════════════════════

fn row_to_study(row: &Row) -> SqlResult<StudyRecord> {
    Ok(StudyRecord {
        study_instance_uid: row.get(0)?,
        patient_name: row.get(1)?,
        patient_id: row.get(2)?,
        study_date: row.get(3)?,
        study_time: row.get(4)?,
        study_description: row.get(5)?,
        accession_number: row.get(6)?,
        modalities_in_study: row.get(7)?,
        num_series: row.get(8)?,
        num_instances: row.get(9)?,
        source_pacs: row.get(10)?,
    })
}

fn row_to_instance(row: &Row) -> SqlResult<InstanceRecord> {
    Ok(InstanceRecord {
        sop_instance_uid: row.get(0)?,
        series_instance_uid: row.get(1)?,
        study_instance_uid: row.get(2)?,
        instance_number: row.get(3)?,
        slice_location: row.get(4)?,
        rows: row.get(5)?,
        columns: row.get(6)?,
        bits_allocated: row.get(7)?,
        bits_stored: row.get::<_, Option<i32>>(8)?.unwrap_or(16),
        samples_per_pixel: row.get::<_, Option<i32>>(9)?.unwrap_or(1),
        window_center: row.get(10)?,
        window_width: row.get(11)?,
        rescale_slope: row.get::<_, Option<f64>>(12)?.unwrap_or(1.0),
        rescale_intercept: row.get::<_, Option<f64>>(13)?.unwrap_or(0.0),
        pixel_spacing_row: row.get(14)?,
        pixel_spacing_col: row.get(15)?,
        image_position_x: row.get(16)?,
        image_position_y: row.get(17)?,
        image_position_z: row.get(18)?,
        image_orientation: row.get(19)?,
        slice_thickness: row.get(20)?,
        cache_status: row.get::<_, Option<String>>(21)?.unwrap_or_else(|| "none".to_string()),
        number_of_frames: row.get::<_, Option<i32>>(22)?.unwrap_or(1),
    })
}
