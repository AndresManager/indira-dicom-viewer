//! Error types for the Indira backend
//!
//! This module defines all error types used throughout the application,
//! using `thiserror` for ergonomic error handling.

use thiserror::Error;

/// Main application error type
#[derive(Error, Debug)]
pub enum AppError {
    /// Cache-related errors
    #[error("Cache error: {0}")]
    Cache(#[from] CacheError),

    /// Database errors
    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),

    /// DICOM parsing/decoding errors
    #[error("DICOM error: {0}")]
    Dicom(String),

    /// IO errors
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),

    /// HTTP client errors
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),

    /// Serialization errors
    #[error("Serialization error: {0}")]
    Serialization(#[from] serde_json::Error),

    /// Configuration errors
    #[error("Configuration error: {0}")]
    Config(String),

    /// General internal errors
    #[error("Internal error: {0}")]
    Internal(String),
}

/// Cache-specific errors
#[derive(Error, Debug)]
pub enum CacheError {
    /// Entry not found in any cache level
    #[error("Cache miss for key: {0}")]
    NotFound(String),

    /// Cache is full and eviction failed
    #[error("Cache full, cannot store: {0}")]
    Full(String),

    /// Memory mapping error
    #[error("Memory map error: {0}")]
    Mmap(String),

    /// Invalid cache entry
    #[error("Invalid cache entry: {0}")]
    Invalid(String),
}

/// Result type alias for convenience
pub type AppResult<T> = Result<T, AppError>;

// Implement conversion from AppError to Tauri InvokeError
// This allows returning AppError from Tauri commands
impl From<AppError> for tauri::ipc::InvokeError {
    fn from(err: AppError) -> Self {
        tauri::ipc::InvokeError::from(err.to_string())
    }
}

impl From<CacheError> for tauri::ipc::InvokeError {
    fn from(err: CacheError) -> Self {
        tauri::ipc::InvokeError::from(err.to_string())
    }
}
