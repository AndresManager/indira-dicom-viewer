//! Indira DICOM Viewer - Main Entry Point
//!
//! This is the desktop application entry point that launches the Tauri app.

// Prevents additional console window on Windows in release
#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

fn main() {
    indira_lib::run();
}
