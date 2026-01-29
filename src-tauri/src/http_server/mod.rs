//! Local HTTP Server
//!
//! Axum-based HTTP server for serving pixel data to Cornerstone.js
//! Runs on 127.0.0.1 for local-only access.
//! Uses rayon for parallel pixel processing.

use axum::{
    extract::{Path as AxumPath, Query, State},
    http::StatusCode,
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tokio::net::TcpListener;
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;

use crate::cache::CacheLevel;
use crate::dicom;
use crate::mpr::{self, MprOrientation, SlicePlane, VolumeData};
use crate::state::AppState;
use std::sync::RwLock as StdRwLock;

/// Image metadata for Cornerstone
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageMetadata {
    pub rows: u16,
    pub columns: u16,
    pub bits_allocated: u16,
    pub bits_stored: u16,
    pub high_bit: u16,
    pub pixel_representation: u16,
    pub samples_per_pixel: u16,
    pub photometric_interpretation: String,
    pub window_center: f64,
    pub window_width: f64,
    pub rescale_slope: f64,
    pub rescale_intercept: f64,
    pub pixel_spacing: Option<[f64; 2]>,
    pub number_of_frames: u32,
}

#[derive(Debug, Deserialize)]
pub struct FrameQuery {
    pub frame: Option<u32>,
    pub window_center: Option<f64>,
    pub window_width: Option<f64>,
}

/// Start the local HTTP server
pub async fn start_server(state: Arc<AppState>) -> anyhow::Result<()> {
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let app = Router::new()
        .route("/health", get(health_check))
        .route("/image/:sop_uid", get(get_image))
        .route("/image/:sop_uid/png", get(get_image_png))
        .route("/image/:sop_uid/metadata", get(get_image_metadata))
        .route("/image/:sop_uid/thumbnail", get(get_thumbnail))
        .route("/studies", get(list_studies))
        // MPR endpoints
        .route("/mpr/:series_uid/info", get(get_mpr_info))
        .route("/mpr/:series_uid/slice/:orientation", get(get_mpr_slice))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state.clone());

    let addr = format!("127.0.0.1:{}", state.http_port);
    tracing::info!(addr = %addr, "Starting local HTTP server");

    let listener = TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}

/// Health check endpoint
async fn health_check() -> impl IntoResponse {
    (StatusCode::OK, "OK")
}

/// Get full image pixel data (binary)
async fn get_image(
    AxumPath(sop_uid): AxumPath<String>,
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    tracing::debug!(sop_uid = %sop_uid, "Image request");

    // First check cache
    if let Some(entry) = state.cache.get(&sop_uid).await {
        let cache_level = entry.level.as_str();
        let headers = [
            ("content-type", "application/octet-stream"),
            ("x-cache-hit", cache_level),
        ];
        return (StatusCode::OK, headers, entry.data);
    }

    // Try to load from file
    if let Some((_, _, instance)) = state.get_instance(&sop_uid) {
        if let Some(file_path) = &instance.file_path {
            let path = file_path.clone();
            match tokio::task::spawn_blocking(move || dicom::extract_pixel_data(&path)).await {
                Ok(Ok(pixel_result)) => {
                    let data = pixel_result.data;
                    state
                        .cache
                        .store(&sop_uid, data.clone(), CacheLevel::L1Memory)
                        .await;
                    let headers = [
                        ("content-type", "application/octet-stream"),
                        ("x-cache-hit", "FILE"),
                    ];
                    return (StatusCode::OK, headers, data);
                }
                Ok(Err(e)) => {
                    tracing::error!(error = %e, sop_uid = %sop_uid, "Failed to extract pixel data");
                }
                Err(e) => {
                    tracing::error!(error = %e, "Blocking task panicked");
                }
            }
        }
    }

    tracing::warn!(sop_uid = %sop_uid, "Image not found");
    (
        StatusCode::NOT_FOUND,
        [
            ("content-type", "text/plain"),
            ("x-cache-hit", "MISS"),
        ],
        b"Not found".to_vec(),
    )
}

/// Get image metadata for Cornerstone
async fn get_image_metadata(
    AxumPath(sop_uid): AxumPath<String>,
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    tracing::debug!(sop_uid = %sop_uid, "Metadata request");

    if let Some((_, _, instance)) = state.get_instance(&sop_uid) {
        let metadata = ImageMetadata {
            rows: instance.rows,
            columns: instance.columns,
            bits_allocated: instance.bits_allocated,
            bits_stored: instance.bits_stored,
            high_bit: instance.bits_stored.saturating_sub(1),
            pixel_representation: instance.pixel_representation,
            samples_per_pixel: instance.samples_per_pixel,
            photometric_interpretation: instance.photometric_interpretation.clone(),
            window_center: instance.window_center.unwrap_or(127.0),
            window_width: instance.window_width.unwrap_or(256.0),
            rescale_slope: instance.rescale_slope,
            rescale_intercept: instance.rescale_intercept,
            pixel_spacing: instance.pixel_spacing.map(|(r, c)| [r, c]),
            number_of_frames: instance.number_of_frames,
        };
        return (StatusCode::OK, Json(metadata)).into_response();
    }

    (StatusCode::NOT_FOUND, "Metadata not found").into_response()
}

/// Get image as PNG — supports 8/16-bit, signed/unsigned, multi-frame, grayscale and RGB.
/// Uses pixel_cache to avoid re-reading DICOM files from disk on every frame request.
async fn get_image_png(
    AxumPath(sop_uid): AxumPath<String>,
    Query(query): Query<FrameQuery>,
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    tracing::debug!(sop_uid = %sop_uid, frame = ?query.frame, "PNG image request");

    let instance_data = state.get_instance(&sop_uid);
    let (study, series, instance) = match instance_data {
        Some(data) => data,
        None => {
            tracing::warn!(sop_uid = %sop_uid, "Instance not found");
            return (
                StatusCode::NOT_FOUND,
                [
                    ("content-type", "text/plain"),
                    ("cache-control", "no-store"),
                ],
                b"Instance not found".to_vec(),
            );
        }
    };

    let file_path = match &instance.file_path {
        Some(fp) => fp.clone(),
        None => {
            tracing::error!(sop_uid = %sop_uid, "No file path for instance");
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                [
                    ("content-type", "text/plain"),
                    ("cache-control", "no-store"),
                ],
                b"No file path".to_vec(),
            );
        }
    };

    let rows = instance.rows as usize;
    let cols = instance.columns as usize;
    let bits_allocated = instance.bits_allocated;
    let pixel_representation = instance.pixel_representation;
    let samples_per_pixel = instance.samples_per_pixel as usize;
    let slope = instance.rescale_slope;
    let intercept = instance.rescale_intercept;
    let window_center = query.window_center.or(instance.window_center);
    let window_width = query.window_width.or(instance.window_width);
    let photometric = instance.photometric_interpretation.clone();
    let requested_frame = query.frame.unwrap_or(0);

    let study_uid = study.study_uid.clone();
    let series_uid = series.series_uid.clone();
    let app_state = state.clone();
    let sop_key = sop_uid.clone();

    let result = tokio::task::spawn_blocking(move || {
        // 1. Check pixel_cache (L1 in-memory) — fastest
        let pixel_data = if let Some(cached) = app_state.pixel_cache.get(&sop_key) {
            tracing::debug!(sop_uid = %sop_key, "Pixel cache HIT (L1)");
            cached.value().clone()
        }
        // 2. Check L2 disk cache — decoded pixel data persisted from previous sessions
        else if let Some((data, frame_count, frame_size)) =
            app_state.cache.load_l2(&study_uid, &series_uid, &sop_key)
        {
            tracing::debug!(sop_uid = %sop_key, "L2 disk cache HIT");
            let pixel_result = crate::dicom::PixelDataResult {
                data,
                frame_count,
                frame_size,
            };
            let arc = Arc::new(pixel_result);
            app_state.pixel_cache.insert(sop_key.clone(), arc.clone());
            arc
        }
        // 3. Read from DICOM file — slowest, then populate L1 + L2
        else {
            tracing::debug!(sop_uid = %sop_key, "Cache MISS — reading DICOM from disk");
            let extracted = dicom::extract_pixel_data(&file_path)?;
            let arc = Arc::new(extracted);
            app_state.pixel_cache.insert(sop_key.clone(), arc.clone());

            // Write L2 in background to avoid blocking the response
            let cache = app_state.cache.clone();
            let s_uid = study_uid.clone();
            let se_uid = series_uid.clone();
            let sop = sop_key.clone();
            let data = arc.data.clone();
            let fc = arc.frame_count as u32;
            let fs = arc.frame_size as u64;
            std::thread::spawn(move || {
                cache.store_l2(&s_uid, &se_uid, &sop, &data, fc, fs);
            });

            arc
        };

        let frame_data = dicom::extract_frame(&pixel_data, requested_frame);
        render_frame_to_png(
            frame_data, rows, cols, bits_allocated, pixel_representation,
            samples_per_pixel, slope, intercept, window_center, window_width,
            &photometric,
        )
    })
    .await;

    match result {
        Ok(Ok(png_data)) => (
            StatusCode::OK,
            [
                ("content-type", "image/png"),
                ("cache-control", "public, max-age=3600"),
            ],
            png_data,
        ),
        Ok(Err(e)) => {
            tracing::error!(error = %e, sop_uid = %sop_uid, "PNG render failed");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                [
                    ("content-type", "text/plain"),
                    ("cache-control", "no-store"),
                ],
                format!("Render error: {}", e).into_bytes(),
            )
        }
        Err(e) => {
            tracing::error!(error = %e, "Blocking task panicked");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                [
                    ("content-type", "text/plain"),
                    ("cache-control", "no-store"),
                ],
                b"Internal error".to_vec(),
            )
        }
    }
}

/// Render a single frame (already extracted) to PNG bytes.
fn render_frame_to_png(
    frame_data: &[u8],
    rows: usize,
    cols: usize,
    bits_allocated: u16,
    pixel_representation: u16,
    samples_per_pixel: usize,
    slope: f64,
    intercept: f64,
    window_center: Option<f64>,
    window_width: Option<f64>,
    photometric: &str,
) -> Result<Vec<u8>, String> {
    tracing::debug!(
        frame_data_len = frame_data.len(),
        bits_allocated = bits_allocated,
        samples_per_pixel = samples_per_pixel,
        rows = rows, cols = cols,
        "Rendering frame to PNG"
    );

    let is_rgb = samples_per_pixel >= 3;
    if is_rgb {
        return render_rgb_png(frame_data, rows, cols, samples_per_pixel, bits_allocated);
    }

    // --- Grayscale path (parallelized with rayon) ---
    let values: Vec<f64> = if bits_allocated == 8 {
        if pixel_representation == 1 {
            frame_data.par_iter().map(|&b| (b as i8) as f64 * slope + intercept).collect()
        } else {
            frame_data.par_iter().map(|&b| b as f64 * slope + intercept).collect()
        }
    } else if bits_allocated == 16 {
        if pixel_representation == 1 {
            frame_data.par_chunks_exact(2)
                .map(|b| i16::from_le_bytes([b[0], b[1]]) as f64 * slope + intercept)
                .collect()
        } else {
            frame_data.par_chunks_exact(2)
                .map(|b| u16::from_le_bytes([b[0], b[1]]) as f64 * slope + intercept)
                .collect()
        }
    } else if bits_allocated == 32 {
        frame_data.par_chunks_exact(4)
            .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]) as f64 * slope + intercept)
            .collect()
    } else {
        return Err(format!("Unsupported bits_allocated: {}", bits_allocated));
    };

    if values.is_empty() {
        return Err("No pixel values extracted".to_string());
    }

    let actual_min = values.iter().cloned().fold(f64::INFINITY, f64::min);
    let actual_max = values.iter().cloned().fold(f64::NEG_INFINITY, f64::max);

    let (min_val, max_val) = match (window_center, window_width) {
        (Some(wc), Some(ww)) if ww > 0.0 => {
            let dicom_min = wc - ww / 2.0;
            let dicom_max = wc + ww / 2.0;
            if actual_max < dicom_min || actual_min > dicom_max {
                auto_window(actual_min, actual_max)
            } else {
                (dicom_min, dicom_max)
            }
        }
        _ => {
            if bits_allocated == 8 && actual_min >= 0.0 && actual_max <= 255.0 {
                (0.0, 255.0)
            } else {
                auto_window(actual_min, actual_max)
            }
        }
    };

    tracing::debug!(actual_min, actual_max, min_val, max_val, "Window/Level");

    let invert = photometric == "MONOCHROME1";
    let pixel_count = rows * cols;

    // Parallel pixel normalization with rayon
    let gray_pixels: Vec<u8> = values[..pixel_count.min(values.len())]
        .par_iter()
        .map(|&v| {
            let range = max_val - min_val;
            let normalized = if range > 0.0 {
                ((v - min_val) / range).clamp(0.0, 1.0)
            } else {
                0.5
            };
            let value = if invert { 1.0 - normalized } else { normalized };
            (value * 255.0) as u8
        })
        .collect();

    let gray_pixels = if gray_pixels.len() < pixel_count {
        let mut padded = gray_pixels;
        padded.resize(pixel_count, 0);
        padded
    } else {
        gray_pixels
    };

    encode_grayscale_png(&gray_pixels, cols, rows)
}

fn auto_window(min: f64, max: f64) -> (f64, f64) {
    let margin = (max - min) * 0.05;
    (min - margin, max + margin)
}

/// Render RGB pixel data to PNG
fn render_rgb_png(
    frame_data: &[u8],
    rows: usize,
    cols: usize,
    samples_per_pixel: usize,
    bits_allocated: u16,
) -> Result<Vec<u8>, String> {
    let pixel_count = rows * cols;
    let bytes_per_sample = (bits_allocated as usize + 7) / 8;

    let mut rgb_pixels = Vec::with_capacity(pixel_count * 3);
    for i in 0..pixel_count {
        let offset = i * samples_per_pixel * bytes_per_sample;
        for ch in 0..3 {
            let ch_offset = offset + ch * bytes_per_sample;
            if ch_offset < frame_data.len() {
                if bytes_per_sample == 1 {
                    rgb_pixels.push(frame_data[ch_offset]);
                } else if bytes_per_sample == 2 && ch_offset + 1 < frame_data.len() {
                    let val = u16::from_le_bytes([frame_data[ch_offset], frame_data[ch_offset + 1]]);
                    rgb_pixels.push((val >> 8) as u8);
                } else {
                    rgb_pixels.push(0);
                }
            } else {
                rgb_pixels.push(0);
            }
        }
    }

    encode_rgb_png(&rgb_pixels, cols, rows)
}

fn encode_grayscale_png(pixels: &[u8], width: usize, height: usize) -> Result<Vec<u8>, String> {
    let mut png_data = Vec::new();
    let mut encoder = png::Encoder::new(&mut png_data, width as u32, height as u32);
    encoder.set_color(png::ColorType::Grayscale);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header().map_err(|e| format!("PNG header: {}", e))?;
    writer.write_image_data(pixels).map_err(|e| format!("PNG write: {}", e))?;
    drop(writer);
    tracing::info!(png_size = png_data.len(), width, height, "PNG encoded");
    Ok(png_data)
}

fn encode_rgb_png(pixels: &[u8], width: usize, height: usize) -> Result<Vec<u8>, String> {
    let mut png_data = Vec::new();
    let mut encoder = png::Encoder::new(&mut png_data, width as u32, height as u32);
    encoder.set_color(png::ColorType::Rgb);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header().map_err(|e| format!("PNG header: {}", e))?;
    writer.write_image_data(pixels).map_err(|e| format!("PNG write: {}", e))?;
    drop(writer);
    Ok(png_data)
}

/// Get image thumbnail (downsampled to ~128px max dimension)
async fn get_thumbnail(
    AxumPath(sop_uid): AxumPath<String>,
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    tracing::debug!(sop_uid = %sop_uid, "Thumbnail request");

    let instance_data = state.get_instance(&sop_uid);
    let (study, series, instance) = match instance_data {
        Some(data) => data,
        None => {
            return (
                StatusCode::NOT_FOUND,
                [("content-type", "text/plain"), ("cache-control", "no-store")],
                b"Not found".to_vec(),
            );
        }
    };

    let file_path = match &instance.file_path {
        Some(fp) => fp.clone(),
        None => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                [("content-type", "text/plain"), ("cache-control", "no-store")],
                b"No file path".to_vec(),
            );
        }
    };

    let rows = instance.rows as usize;
    let cols = instance.columns as usize;
    let bits_allocated = instance.bits_allocated;
    let pixel_representation = instance.pixel_representation;
    let samples_per_pixel = instance.samples_per_pixel as usize;
    let slope = instance.rescale_slope;
    let intercept = instance.rescale_intercept;
    let window_center = instance.window_center;
    let window_width = instance.window_width;
    let photometric = instance.photometric_interpretation.clone();
    let study_uid = study.study_uid.clone();
    let series_uid = series.series_uid.clone();

    let app_state = state.clone();
    let sop_key = sop_uid.clone();

    let result = tokio::task::spawn_blocking(move || {
        // Reuse the same pixel_cache / L2 pipeline
        let pixel_data = if let Some(cached) = app_state.pixel_cache.get(&sop_key) {
            cached.value().clone()
        } else if let Some((data, frame_count, frame_size)) =
            app_state.cache.load_l2(&study_uid, &series_uid, &sop_key)
        {
            let pixel_result = crate::dicom::PixelDataResult { data, frame_count, frame_size };
            let arc = Arc::new(pixel_result);
            app_state.pixel_cache.insert(sop_key.clone(), arc.clone());
            arc
        } else {
            let extracted = dicom::extract_pixel_data(&file_path)?;
            let arc = Arc::new(extracted);
            app_state.pixel_cache.insert(sop_key.clone(), arc.clone());
            arc
        };

        let frame_data = dicom::extract_frame(&pixel_data, 0);

        // Render full-size grayscale values first
        let full_png = render_frame_to_png(
            frame_data, rows, cols, bits_allocated, pixel_representation,
            samples_per_pixel, slope, intercept, window_center, window_width,
            &photometric,
        )?;

        // Downsample to thumbnail (max 128px on longest side)
        downsample_png(&full_png, 128)
    })
    .await;

    match result {
        Ok(Ok(png_data)) => (
            StatusCode::OK,
            [("content-type", "image/png"), ("cache-control", "public, max-age=86400")],
            png_data,
        ),
        Ok(Err(e)) => {
            tracing::error!(error = %e, sop_uid = %sop_uid, "Thumbnail failed");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                [("content-type", "text/plain"), ("cache-control", "no-store")],
                format!("Error: {}", e).into_bytes(),
            )
        }
        Err(e) => {
            tracing::error!(error = %e, "Thumbnail task panicked");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                [("content-type", "text/plain"), ("cache-control", "no-store")],
                b"Internal error".to_vec(),
            )
        }
    }
}

/// Downsample a PNG to a maximum dimension while preserving aspect ratio
fn downsample_png(png_data: &[u8], max_dim: u32) -> Result<Vec<u8>, String> {
    let decoder = png::Decoder::new(std::io::Cursor::new(png_data));
    let mut reader = decoder.read_info().map_err(|e| format!("PNG decode: {}", e))?;
    let info = reader.info().clone();
    let mut buf = vec![0u8; reader.output_buffer_size()];
    reader.next_frame(&mut buf).map_err(|e| format!("PNG frame: {}", e))?;

    let src_w = info.width as usize;
    let src_h = info.height as usize;

    if src_w <= max_dim as usize && src_h <= max_dim as usize {
        return Ok(png_data.to_vec()); // Already small enough
    }

    let scale = max_dim as f64 / src_w.max(src_h) as f64;
    let dst_w = (src_w as f64 * scale).round() as usize;
    let dst_h = (src_h as f64 * scale).round() as usize;

    let channels = match info.color_type {
        png::ColorType::Grayscale => 1,
        png::ColorType::Rgb => 3,
        png::ColorType::GrayscaleAlpha => 2,
        png::ColorType::Rgba => 4,
        _ => 1,
    };

    // Nearest-neighbor downsampling
    let mut dst = vec![0u8; dst_w * dst_h * channels];
    for y in 0..dst_h {
        let sy = (y * src_h / dst_h).min(src_h - 1);
        for x in 0..dst_w {
            let sx = (x * src_w / dst_w).min(src_w - 1);
            for c in 0..channels {
                dst[(y * dst_w + x) * channels + c] = buf[(sy * src_w + sx) * channels + c];
            }
        }
    }

    let mut out = Vec::new();
    let mut encoder = png::Encoder::new(&mut out, dst_w as u32, dst_h as u32);
    encoder.set_color(info.color_type);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header().map_err(|e| format!("Thumb PNG header: {}", e))?;
    writer.write_image_data(&dst).map_err(|e| format!("Thumb PNG write: {}", e))?;
    drop(writer);
    Ok(out)
}

/// List all loaded studies
async fn list_studies(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let studies = state.list_studies();
    let study_list: Vec<_> = studies
        .iter()
        .map(|s| serde_json::json!({
            "studyUid": s.study_uid,
            "patientName": s.patient_name,
            "patientId": s.patient_id,
            "studyDate": s.study_date,
            "studyDescription": s.study_description,
            "modalities": s.modalities,
            "seriesCount": s.series.len(),
            "instanceCount": s.series.iter().map(|ser| ser.instances.len()).sum::<usize>(),
        }))
        .collect();
    Json(study_list)
}

// ════════════════════════════════════════════════════════════════════════════════
// MPR ENDPOINTS
// ════════════════════════════════════════════════════════════════════════════════

/// Global cache for built volumes (series_uid -> VolumeData)
/// We use a simple lazy_static style approach with a RwLock
static VOLUME_CACHE: std::sync::OnceLock<StdRwLock<std::collections::HashMap<String, Arc<VolumeData>>>> =
    std::sync::OnceLock::new();

fn get_volume_cache() -> &'static StdRwLock<std::collections::HashMap<String, Arc<VolumeData>>> {
    VOLUME_CACHE.get_or_init(|| StdRwLock::new(std::collections::HashMap::new()))
}

/// MPR info response
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MprInfo {
    pub is_capable: bool,
    pub slice_count: usize,
    pub dimensions: Option<[usize; 3]>,
    pub spacing: Option<[f64; 3]>,
    pub origin: Option<[f64; 3]>,
    pub bounds_min: Option<[f64; 3]>,
    pub bounds_max: Option<[f64; 3]>,
    pub center: Option<[f64; 3]>,
}

/// Query parameters for MPR slice request
#[derive(Debug, Deserialize)]
pub struct MprSliceQuery {
    pub position: Option<f64>,     // Position in mm along the normal axis
    pub window_center: Option<f64>,
    pub window_width: Option<f64>,
}

/// Helper to get series instances without holding lock across await
fn get_series_instances_sync(
    state: &AppState,
    series_uid: &str,
) -> Option<Vec<crate::state::LoadedInstance>> {
    let studies = state.loaded_studies.read();
    for study in studies.values() {
        for series in &study.series {
            if series.series_uid == series_uid {
                return Some(series.instances.clone());
            }
        }
    }
    None
}

/// Helper to get series instances with W/L defaults
fn get_series_instances_with_wl_sync(
    state: &AppState,
    series_uid: &str,
) -> Option<(Vec<crate::state::LoadedInstance>, Option<f64>, Option<f64>)> {
    let studies = state.loaded_studies.read();
    for study in studies.values() {
        for series in &study.series {
            if series.series_uid == series_uid {
                let (wc, ww) = series.instances.first()
                    .map(|i| (i.window_center, i.window_width))
                    .unwrap_or((None, None));
                return Some((series.instances.clone(), wc, ww));
            }
        }
    }
    None
}

/// Get MPR capability info for a series
async fn get_mpr_info(
    AxumPath(series_uid): AxumPath<String>,
    State(state): State<Arc<AppState>>,
) -> Json<MprInfo> {
    tracing::debug!(series_uid = %series_uid, "MPR info request");

    // Get instances without holding lock across await
    let instances = match get_series_instances_sync(&state, &series_uid) {
        Some(i) => i,
        None => {
            return Json(MprInfo {
                is_capable: false,
                slice_count: 0,
                dimensions: None,
                spacing: None,
                origin: None,
                bounds_min: None,
                bounds_max: None,
                center: None,
            });
        }
    };

    let is_capable = mpr::is_mpr_capable(&instances);

    if !is_capable {
        return Json(MprInfo {
            is_capable: false,
            slice_count: instances.len(),
            dimensions: None,
            spacing: None,
            origin: None,
            bounds_min: None,
            bounds_max: None,
            center: None,
        });
    }

    // Try to build or get cached volume
    let volume = get_or_build_volume(&series_uid, &instances, &state).await;

    match volume {
        Ok(vol) => {
            let (bounds_min, bounds_max) = vol.world_bounds();
            let center = vol.center();

            Json(MprInfo {
                is_capable: true,
                slice_count: instances.len(),
                dimensions: Some(vol.dimensions),
                spacing: Some(vol.spacing),
                origin: Some(vol.origin),
                bounds_min: Some(bounds_min),
                bounds_max: Some(bounds_max),
                center: Some(center),
            })
        }
        Err(e) => {
            tracing::warn!(error = %e, "Failed to build volume");
            Json(MprInfo {
                is_capable: false,
                slice_count: instances.len(),
                dimensions: None,
                spacing: None,
                origin: None,
                bounds_min: None,
                bounds_max: None,
                center: None,
            })
        }
    }
}

/// Get a reconstructed MPR slice as PNG
async fn get_mpr_slice(
    AxumPath((series_uid, orientation)): AxumPath<(String, String)>,
    Query(query): Query<MprSliceQuery>,
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    tracing::debug!(series_uid = %series_uid, orientation = %orientation, position = ?query.position, "MPR slice request");

    // Parse orientation
    let orientation = match orientation.to_lowercase().as_str() {
        "axial" => MprOrientation::Axial,
        "sagittal" => MprOrientation::Sagittal,
        "coronal" => MprOrientation::Coronal,
        _ => {
            return (
                StatusCode::BAD_REQUEST,
                [("content-type", "text/plain"), ("cache-control", "no-store")],
                format!("Invalid orientation: {}. Use axial, sagittal, or coronal.", orientation).into_bytes(),
            );
        }
    };

    // Get instances without holding lock across await
    let (instances, window_center_default, window_width_default) =
        match get_series_instances_with_wl_sync(&state, &series_uid) {
            Some(data) => data,
            None => {
                return (
                    StatusCode::NOT_FOUND,
                    [("content-type", "text/plain"), ("cache-control", "no-store")],
                    b"Series not found".to_vec(),
                );
            }
        };

    // Get or build volume
    let volume = match get_or_build_volume(&series_uid, &instances, &state).await {
        Ok(v) => v,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                [("content-type", "text/plain"), ("cache-control", "no-store")],
                format!("Failed to build volume: {}", e).into_bytes(),
            );
        }
    };

    // Determine position (default to center)
    let (_bounds_min, _bounds_max) = volume.world_bounds();
    let center = volume.center();

    let position = query.position.unwrap_or_else(|| match orientation {
        MprOrientation::Axial => center[2],
        MprOrientation::Sagittal => center[0],
        MprOrientation::Coronal => center[1],
    });

    // Create slice plane
    let plane = match orientation {
        MprOrientation::Axial => SlicePlane::axial(position, &volume),
        MprOrientation::Sagittal => SlicePlane::sagittal(position, &volume),
        MprOrientation::Coronal => SlicePlane::coronal(position, &volume),
    };

    // Reconstruct the slice (in a blocking task)
    let vol = volume.clone();
    let result = tokio::task::spawn_blocking(move || {
        let slice_data = mpr::reconstruct_slice(&vol, &plane);
        (slice_data, plane.width, plane.height, vol.rescale_slope, vol.rescale_intercept)
    })
    .await;

    let (slice_data, width, height, slope, intercept) = match result {
        Ok(data) => data,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                [("content-type", "text/plain"), ("cache-control", "no-store")],
                format!("Reconstruction failed: {}", e).into_bytes(),
            );
        }
    };

    // Apply rescale and window/level, then encode to PNG
    let window_center = query.window_center.or(window_center_default).unwrap_or(40.0);
    let window_width = query.window_width.or(window_width_default).unwrap_or(400.0);

    let result = tokio::task::spawn_blocking(move || {
        render_mpr_slice_to_png(&slice_data, width, height, slope, intercept, window_center, window_width)
    })
    .await;

    match result {
        Ok(Ok(png_data)) => (
            StatusCode::OK,
            [("content-type", "image/png"), ("cache-control", "no-store")],
            png_data,
        ),
        Ok(Err(e)) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            [("content-type", "text/plain"), ("cache-control", "no-store")],
            format!("PNG render failed: {}", e).into_bytes(),
        ),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            [("content-type", "text/plain"), ("cache-control", "no-store")],
            format!("Task failed: {}", e).into_bytes(),
        ),
    }
}

/// Get or build a volume for a series (with caching)
async fn get_or_build_volume(
    series_uid: &str,
    instances: &[crate::state::LoadedInstance],
    state: &Arc<AppState>,
) -> Result<Arc<VolumeData>, String> {
    let cache = get_volume_cache();

    // Check cache first
    {
        let read_guard = cache.read().map_err(|e| format!("Lock poisoned: {}", e))?;
        if let Some(vol) = read_guard.get(series_uid) {
            return Ok(vol.clone());
        }
    }

    // Build the volume
    let mut sorted_instances = instances.to_vec();
    mpr::sort_instances_by_position(&mut sorted_instances);

    let pixel_cache = &state.pixel_cache;
    let volume = VolumeData::from_instances(&sorted_instances, pixel_cache)?;
    let arc = Arc::new(volume);

    // Cache it
    {
        let mut write_guard = cache.write().map_err(|e| format!("Lock poisoned: {}", e))?;
        write_guard.insert(series_uid.to_string(), arc.clone());
    }

    Ok(arc)
}

/// Render MPR slice data (i16 values) to PNG
fn render_mpr_slice_to_png(
    slice_data: &[i16],
    width: usize,
    height: usize,
    slope: f64,
    intercept: f64,
    window_center: f64,
    window_width: f64,
) -> Result<Vec<u8>, String> {
    let min_val = window_center - window_width / 2.0;
    let max_val = window_center + window_width / 2.0;

    let pixel_count = width * height;
    let gray_pixels: Vec<u8> = slice_data
        .iter()
        .take(pixel_count)
        .map(|&raw| {
            let hu = raw as f64 * slope + intercept;
            let normalized = ((hu - min_val) / (max_val - min_val)).clamp(0.0, 1.0);
            (normalized * 255.0) as u8
        })
        .collect();

    encode_grayscale_png(&gray_pixels, width, height)
}
