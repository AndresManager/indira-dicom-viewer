//! DICOM Processing Module
//!
//! Handles parsing and decoding of DICOM files using dicom-rs.
//! Uses rayon for parallel processing of large studies.

use dicom::object::DefaultDicomObject;
use rayon::prelude::*;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

/// Progress callback type for directory scanning
/// Called with (current_count, total_count)
pub type ScanProgressFn = Box<dyn Fn(usize, usize) + Send + Sync>;

/// Parsed DICOM metadata
#[derive(Debug, Clone)]
pub struct DicomMetadata {
    pub sop_instance_uid: String,
    pub sop_class_uid: String,
    pub study_instance_uid: String,
    pub series_instance_uid: String,
    pub instance_number: Option<i32>,
    pub patient_name: Option<String>,
    pub patient_id: Option<String>,
    pub study_date: Option<String>,
    pub series_description: Option<String>,
    pub modality: Option<String>,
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
    pub transfer_syntax: String,
    pub number_of_frames: u32,
    /// Path to the source DICOM file
    pub file_path: PathBuf,

    // MPR-related fields
    /// Image Position Patient (0020,0032) - [x, y, z] in mm
    pub image_position: Option<[f64; 3]>,
    /// Image Orientation Patient (0020,0037) - [row_x, row_y, row_z, col_x, col_y, col_z]
    pub image_orientation: Option<[f64; 6]>,
    /// Slice Thickness (0018,0050) in mm
    pub slice_thickness: Option<f64>,
    /// Slice Location (0020,1041) in mm
    pub slice_location: Option<f64>,
}

/// Result of pixel data extraction
pub struct PixelDataResult {
    pub data: Vec<u8>,
    pub frame_count: u32,
    pub frame_size: usize,
}

/// Parse a DICOM file and extract metadata
pub fn parse_file(path: &Path) -> Result<DicomMetadata, String> {
    tracing::debug!(path = %path.display(), "Parsing DICOM file");

    let obj = DefaultDicomObject::open_file(path)
        .map_err(|e| format!("Failed to open DICOM file: {}", e))?;

    extract_metadata(&obj, path.to_path_buf())
}

/// Parse DICOM from bytes (file_path will be empty)
pub fn parse_bytes(data: &[u8]) -> Result<DicomMetadata, String> {
    let cursor = std::io::Cursor::new(data);
    let obj = DefaultDicomObject::from_reader(cursor)
        .map_err(|e| format!("Failed to parse DICOM data: {}", e))?;

    extract_metadata(&obj, PathBuf::new())
}

/// Extract metadata from a parsed DICOM object
fn extract_metadata(obj: &DefaultDicomObject, file_path: PathBuf) -> Result<DicomMetadata, String> {
    use dicom::dictionary_std::tags;

    let get_string = |tag| -> Option<String> {
        obj.element(tag)
            .ok()
            .and_then(|e| e.to_str().ok())
            .map(|s| s.trim().to_string())
    };

    let get_u16 = |tag| -> u16 {
        obj.element(tag)
            .ok()
            .and_then(|e| e.to_int::<u16>().ok())
            .unwrap_or(0)
    };

    let get_i32 = |tag| -> Option<i32> {
        obj.element(tag).ok().and_then(|e| e.to_int::<i32>().ok())
    };

    let get_f64 = |tag| -> Option<f64> {
        obj.element(tag).ok().and_then(|e| {
            e.to_float64().ok().or_else(|| {
                e.to_str().ok().and_then(|s| s.trim().parse::<f64>().ok())
            })
        })
    };

    let sop_instance_uid = get_string(tags::SOP_INSTANCE_UID)
        .ok_or_else(|| "Missing SOP Instance UID".to_string())?;

    let sop_class_uid =
        get_string(tags::SOP_CLASS_UID).ok_or_else(|| "Missing SOP Class UID".to_string())?;

    let study_instance_uid = get_string(tags::STUDY_INSTANCE_UID)
        .ok_or_else(|| "Missing Study Instance UID".to_string())?;

    let series_instance_uid = get_string(tags::SERIES_INSTANCE_UID)
        .ok_or_else(|| "Missing Series Instance UID".to_string())?;

    let transfer_syntax = obj
        .meta()
        .transfer_syntax()
        .trim()
        .to_string();

    // Get photometric interpretation with default
    let photometric_interpretation = get_string(tags::PHOTOMETRIC_INTERPRETATION)
        .unwrap_or_else(|| "MONOCHROME2".to_string());

    // Parse pixel spacing (format: "row\\column")
    let pixel_spacing = get_string(tags::PIXEL_SPACING).and_then(|s| {
        let parts: Vec<&str> = s.split('\\').collect();
        if parts.len() >= 2 {
            let row = parts[0].trim().parse::<f64>().ok()?;
            let col = parts[1].trim().parse::<f64>().ok()?;
            Some((row, col))
        } else {
            None
        }
    });

    // Get number of frames (default 1)
    let number_of_frames = get_string(tags::NUMBER_OF_FRAMES)
        .and_then(|s| s.trim().parse::<u32>().ok())
        .unwrap_or(1);

    // MPR-related tags
    // Slice Location (0020,1041)
    let slice_location = get_f64(tags::SLICE_LOCATION);

    // Slice Thickness (0018,0050)
    let slice_thickness = get_f64(tags::SLICE_THICKNESS);

    // Image Position Patient (0020,0032) - format: "x\\y\\z"
    let image_position = get_string(tags::IMAGE_POSITION_PATIENT).and_then(|s| {
        let parts: Vec<&str> = s.split('\\').collect();
        if parts.len() >= 3 {
            let x = parts[0].trim().parse::<f64>().ok()?;
            let y = parts[1].trim().parse::<f64>().ok()?;
            let z = parts[2].trim().parse::<f64>().ok()?;
            Some([x, y, z])
        } else {
            None
        }
    });

    // Image Orientation Patient (0020,0037) - format: "row_x\\row_y\\row_z\\col_x\\col_y\\col_z"
    let image_orientation = get_string(tags::IMAGE_ORIENTATION_PATIENT).and_then(|s| {
        let parts: Vec<&str> = s.split('\\').collect();
        if parts.len() >= 6 {
            let values: Option<Vec<f64>> = parts[0..6]
                .iter()
                .map(|p| p.trim().parse::<f64>().ok())
                .collect();
            values.map(|v| [v[0], v[1], v[2], v[3], v[4], v[5]])
        } else {
            None
        }
    });

    Ok(DicomMetadata {
        sop_instance_uid,
        sop_class_uid,
        study_instance_uid,
        series_instance_uid,
        instance_number: get_i32(tags::INSTANCE_NUMBER),
        patient_name: get_string(tags::PATIENT_NAME),
        patient_id: get_string(tags::PATIENT_ID),
        study_date: get_string(tags::STUDY_DATE),
        series_description: get_string(tags::SERIES_DESCRIPTION),
        modality: get_string(tags::MODALITY),
        rows: get_u16(tags::ROWS),
        columns: get_u16(tags::COLUMNS),
        bits_allocated: get_u16(tags::BITS_ALLOCATED),
        bits_stored: get_u16(tags::BITS_STORED),
        pixel_representation: get_u16(tags::PIXEL_REPRESENTATION),
        samples_per_pixel: get_u16(tags::SAMPLES_PER_PIXEL).max(1),
        photometric_interpretation,
        window_center: get_f64(tags::WINDOW_CENTER),
        window_width: get_f64(tags::WINDOW_WIDTH),
        rescale_slope: get_f64(tags::RESCALE_SLOPE).unwrap_or(1.0),
        rescale_intercept: get_f64(tags::RESCALE_INTERCEPT).unwrap_or(0.0),
        pixel_spacing,
        transfer_syntax,
        number_of_frames,
        file_path,
        // MPR fields
        image_position,
        image_orientation,
        slice_thickness,
        slice_location,
    })
}

/// Extract pixel data from a DICOM file with multiple fallback strategies.
pub fn extract_pixel_data(path: &Path) -> Result<PixelDataResult, String> {
    use dicom::dictionary_std::tags;

    tracing::info!(path = %path.display(), "Extracting pixel data");

    let obj = DefaultDicomObject::open_file(path)
        .map_err(|e| format!("Failed to open DICOM file: {}", e))?;

    // Get image dimensions for frame size calculation
    let rows = obj.element(tags::ROWS)
        .ok().and_then(|e| e.to_int::<u16>().ok()).unwrap_or(0) as usize;
    let cols = obj.element(tags::COLUMNS)
        .ok().and_then(|e| e.to_int::<u16>().ok()).unwrap_or(0) as usize;
    let bits_allocated = obj.element(tags::BITS_ALLOCATED)
        .ok().and_then(|e| e.to_int::<u16>().ok()).unwrap_or(8) as usize;
    let samples_per_pixel = obj.element(tags::SAMPLES_PER_PIXEL)
        .ok().and_then(|e| e.to_int::<u16>().ok()).unwrap_or(1).max(1) as usize;
    let num_frames = obj.element(tags::NUMBER_OF_FRAMES)
        .ok()
        .and_then(|e| e.to_str().ok().map(|s| s.trim().to_string()))
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(1);

    let bytes_per_pixel = (bits_allocated + 7) / 8;
    let frame_size = rows * cols * samples_per_pixel * bytes_per_pixel;

    tracing::info!(
        rows = rows, cols = cols, bits_allocated = bits_allocated,
        samples_per_pixel = samples_per_pixel, num_frames = num_frames,
        frame_size = frame_size,
        "Image dimensions"
    );

    // Strategy 1: Try dicom-pixeldata decode (handles decompression for supported codecs)
    {
        use dicom_pixeldata::PixelDecoder;
        match obj.decode_pixel_data() {
            Ok(pixel_data) => {
                let data = pixel_data.data().to_vec();
                tracing::info!(data_len = data.len(), "Decoded via dicom-pixeldata");
                return Ok(PixelDataResult {
                    data,
                    frame_count: num_frames,
                    frame_size,
                });
            }
            Err(e) => {
                tracing::warn!(error = %e, "dicom-pixeldata decode failed, trying raw extraction");
            }
        }
    }

    // Strategy 2: Read raw PixelData element bytes
    let transfer_syntax = obj.meta().transfer_syntax().trim().to_string();
    tracing::info!(transfer_syntax = %transfer_syntax, "Attempting raw pixel data extraction");

    match obj.element(tags::PIXEL_DATA) {
        Ok(elem) => {
            match elem.to_bytes() {
                Ok(bytes) => {
                    let data = bytes.to_vec();
                    tracing::info!(data_len = data.len(), "Extracted raw pixel data via to_bytes");
                    Ok(PixelDataResult {
                        data,
                        frame_count: num_frames,
                        frame_size,
                    })
                }
                Err(e) => Err(format!(
                    "Cannot extract pixel data. Transfer syntax '{}' may need codec support. Error: {}",
                    transfer_syntax, e
                ))
            }
        }
        Err(_) => Err(format!(
            "No pixel data found in DICOM file. Transfer syntax: '{}'",
            transfer_syntax
        ))
    }
}

/// Extract a single frame from pixel data
pub fn extract_frame(pixel_result: &PixelDataResult, frame: u32) -> &[u8] {
    if pixel_result.frame_size == 0 || pixel_result.data.is_empty() {
        return &pixel_result.data;
    }

    let start = (frame as usize) * pixel_result.frame_size;
    let end = start + pixel_result.frame_size;

    if end <= pixel_result.data.len() {
        &pixel_result.data[start..end]
    } else {
        // Single frame or frame doesn't fit: return all data
        &pixel_result.data
    }
}

/// Scan a directory for DICOM files (parallel version using rayon)
pub fn scan_directory(dir: &Path) -> Result<Vec<DicomMetadata>, String> {
    scan_directory_with_progress(dir, None)
}

/// Scan a directory for DICOM files with optional progress callback
/// Uses rayon for parallel parsing - significantly faster for large studies
pub fn scan_directory_with_progress(
    dir: &Path,
    progress_fn: Option<ScanProgressFn>,
) -> Result<Vec<DicomMetadata>, String> {
    if !dir.is_dir() {
        return Err(format!("Not a directory: {}", dir.display()));
    }

    // Phase 1: Collect all file paths (fast, sequential)
    let mut file_paths = Vec::new();
    collect_files_recursive(dir, &mut file_paths);
    let total_files = file_paths.len();

    if total_files == 0 {
        tracing::info!("No files found in directory");
        return Ok(Vec::new());
    }

    tracing::info!(total_files = total_files, "Collected files for parallel scanning");

    // Phase 2: Parse files in parallel using rayon
    let processed = AtomicUsize::new(0);

    let results: Vec<DicomMetadata> = file_paths
        .par_iter()
        .filter_map(|path| {
            let result = parse_file(path).ok();

            // Update progress
            let current = processed.fetch_add(1, Ordering::Relaxed) + 1;
            if let Some(ref callback) = progress_fn {
                callback(current, total_files);
            }

            // Log progress every 10 files for large studies
            if current % 10 == 0 || current == total_files {
                tracing::debug!(current = current, total = total_files, "Scanning progress");
            }

            result
        })
        .collect();

    tracing::info!(count = results.len(), total_files = total_files, "Scanned DICOM files (parallel)");
    Ok(results)
}

/// Collect all file paths recursively (fast, no parsing)
fn collect_files_recursive(dir: &Path, paths: &mut Vec<PathBuf>) {
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                collect_files_recursive(&path, paths);
            } else if path.is_file() {
                // Skip hidden files and common non-DICOM files
                let filename = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
                if !filename.starts_with('.') && !filename.ends_with(".txt") && !filename.ends_with(".xml") {
                    paths.push(path);
                }
            }
        }
    }
}

/// Parse individual DICOM files (not a directory scan) - uses rayon for parallel parsing
pub fn parse_files(paths: &[PathBuf]) -> Result<Vec<DicomMetadata>, String> {
    parse_files_with_progress(paths, None)
}

/// Parse individual DICOM files in parallel with optional progress callback
pub fn parse_files_with_progress(
    paths: &[PathBuf],
    progress_fn: Option<ScanProgressFn>,
) -> Result<Vec<DicomMetadata>, String> {
    let total = paths.len();
    let processed = AtomicUsize::new(0);

    let results: Vec<DicomMetadata> = paths
        .par_iter()
        .filter_map(|path| {
            if !path.is_file() {
                return None;
            }

            let result = match parse_file(path) {
                Ok(metadata) => Some(metadata),
                Err(e) => {
                    tracing::warn!(path = %path.display(), error = %e, "Skipping file");
                    None
                }
            };

            // Update progress
            let current = processed.fetch_add(1, Ordering::Relaxed) + 1;
            if let Some(ref callback) = progress_fn {
                callback(current, total);
            }

            result
        })
        .collect();

    tracing::info!(count = results.len(), total = total, "Parsed individual DICOM files (parallel)");
    Ok(results)
}

/// A single DICOM tag entry for display
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DicomTagEntry {
    pub tag: String,
    pub name: String,
    pub vr: String,
    pub value: String,
}

/// Read all DICOM tags from a file for tag viewer display
pub fn read_all_tags(path: &Path) -> Result<Vec<DicomTagEntry>, String> {
    use dicom::core::header::Header;
    use dicom::core::DataDictionary;

    let obj = DefaultDicomObject::open_file(path)
        .map_err(|e| format!("Failed to open DICOM: {}", e))?;

    let dict = dicom::dictionary_std::StandardDataDictionary;
    let mut entries = Vec::new();

    for elem in obj.into_iter() {
        let tag = elem.tag();
        let tag_str = format!("({:04X},{:04X})", tag.group(), tag.element());

        // Skip pixel data (too large)
        if tag == dicom::dictionary_std::tags::PIXEL_DATA {
            entries.push(DicomTagEntry {
                tag: tag_str,
                name: "PixelData".to_string(),
                vr: format!("{}", elem.vr()),
                value: format!("[Binary data: {} bytes]", elem.to_bytes().map(|b| b.len()).unwrap_or(0)),
            });
            continue;
        }

        let name = dict
            .by_tag(tag)
            .map(|e| e.alias.to_string())
            .unwrap_or_else(|| "Unknown".to_string());

        let vr = format!("{}", elem.vr());

        let value = elem
            .to_str()
            .map(|s| {
                let s = s.trim().to_string();
                if s.len() > 256 { format!("{}...", &s[..256]) } else { s }
            })
            .unwrap_or_else(|_| {
                elem.to_bytes()
                    .map(|b| format!("[{} bytes]", b.len()))
                    .unwrap_or_else(|_| "[unable to read]".to_string())
            });

        entries.push(DicomTagEntry { tag: tag_str, name, vr, value });
    }

    Ok(entries)
}

#[cfg(test)]
mod tests {
    // Tests would require sample DICOM files
}
