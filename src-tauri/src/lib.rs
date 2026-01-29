//! Indira DICOM Viewer - Rust Backend Library
//!
//! This module exposes the core functionality for the Tauri application.
//! It includes cache management, DICOM processing, database operations,
//! and HTTP server for serving images to Cornerstone.

pub mod cache;
pub mod commands;
pub mod db;
pub mod dicom;
pub mod error;
pub mod http_server;
pub mod mpr;
pub mod prefetch;
pub mod state;

pub use error::{AppError, AppResult, CacheError};
pub use state::AppState;

use std::sync::Arc;
use tauri::Manager;
use tracing_subscriber::{fmt, prelude::*, EnvFilter};

const HTTP_PORT: u16 = 8080;

/// Initialize logging with tracing
fn init_logging() {
    let _ = tracing_subscriber::registry()
        .with(fmt::layer())
        .with(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .try_init();
}

/// Main entry point for the Tauri application
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_logging();
    tracing::info!("Starting Indira DICOM Viewer v{}", env!("CARGO_PKG_VERSION"));

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            commands::ping,
            commands::get_version,
            commands::get_study_metadata,
            commands::get_study_series,
            commands::get_series_instances,
            commands::open_local_folder,
            commands::open_dicom_folder,
            commands::open_dicom_files,
            commands::get_loaded_studies,
            commands::get_http_port,
            commands::update_prefetch_window,
            commands::get_dicom_tags,
            commands::export_image_png,
            commands::prefetch_series,
        ])
        .setup(|app| {
            tracing::info!("Application setup starting...");

            // Get app data directory
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("Failed to get app data directory");

            tracing::info!(data_dir = %data_dir.display(), "Using data directory");

            // Initialize application state
            let (app_state_inner, prefetch_rx) =
                AppState::new(data_dir, HTTP_PORT)
                    .expect("Failed to initialize application state");
            let app_state = Arc::new(app_state_inner);

            // Restore previously loaded studies from database
            app_state.restore_studies_from_db();

            // Store state in Tauri
            app.manage(app_state.clone());

            // Start HTTP server in background
            let http_state = app_state.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = http_server::start_server(http_state).await {
                    tracing::error!(error = %e, "HTTP server failed");
                }
            });

            // Start prefetch consumer in background
            let prefetch_state = app_state.clone();
            let max_concurrent = app_state.prefetch.config.max_concurrent;
            tauri::async_runtime::spawn(async move {
                prefetch::run_prefetch_consumer(prefetch_state, prefetch_rx, max_concurrent).await;
            });

            tracing::info!(port = HTTP_PORT, "HTTP server starting on localhost");

            // Run cache cleanup in background (remove files older than 30 days)
            let cleanup_paths = app_state.cache.paths.clone();
            std::thread::spawn(move || {
                let max_age_days = 30;
                if let Err(e) = cache::paths::cleanup_old_files(&cleanup_paths.l2_decoded, max_age_days) {
                    tracing::warn!(error = %e, "L2 cache cleanup failed");
                }
                if let Err(e) = cache::paths::cleanup_old_files(&cleanup_paths.l3_original, max_age_days) {
                    tracing::warn!(error = %e, "L3 cache cleanup failed");
                }
            });

            // Log window information
            if let Some(window) = app.get_webview_window("main") {
                tracing::info!("Main window created successfully");
                let _ = window.set_title("Indira DICOM Viewer");
            }

            tracing::info!("Application setup complete");
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
