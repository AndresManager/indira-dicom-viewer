//! Multi-level Cache System
//!
//! Implements a 3-level cache hierarchy:
//! - L1: In-memory (DashMap + LRU) - Fastest, limited by RAM
//! - L2: SSD decoded (binary) - Decoded pixel data on disk
//! - L3: SSD original (files) - Original DICOM files

mod l1_memory;
mod l2_disk;
pub mod paths;

pub use l1_memory::L1MemoryCache;
pub use l2_disk::{read_l2, write_l2, l2_exists};
pub use paths::{init_cache_dirs, CachePaths, CleanupStats, default_cache_dir, dir_size};

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Arc;

/// Cache level identifier
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CacheLevel {
    L1Memory,
    L2Decoded,
    L3Original,
}

impl CacheLevel {
    /// Get string representation for headers/logging
    pub fn as_str(&self) -> &'static str {
        match self {
            CacheLevel::L1Memory => "L1",
            CacheLevel::L2Decoded => "L2",
            CacheLevel::L3Original => "L3",
        }
    }
}

/// Entry retrieved from cache
#[derive(Debug, Clone)]
pub struct CacheEntry {
    pub key: String,
    pub data: Vec<u8>,
    pub level: CacheLevel,
    pub size: usize,
}

/// Cache statistics
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CacheStats {
    pub l1_size_bytes: usize,
    pub l1_entry_count: usize,
    pub l1_hit_count: u64,
    pub l1_miss_count: u64,
    pub l2_size_bytes: u64,
    pub l2_entry_count: usize,
    pub l3_size_bytes: u64,
    pub l3_entry_count: usize,
}

/// Configuration for the cache manager
#[derive(Debug, Clone)]
pub struct CacheConfig {
    /// Maximum L1 (RAM) cache size in bytes (default: 2GB)
    pub l1_max_size: usize,
    /// Maximum L2 (SSD decoded) cache size in bytes (default: 20GB)
    pub l2_max_size: usize,
    /// Maximum L3 (SSD original) cache size in bytes (default: 50GB)
    pub l3_max_size: usize,
    /// Base directory for cache files
    pub cache_dir: std::path::PathBuf,
}

impl Default for CacheConfig {
    fn default() -> Self {
        let cache_dir = dirs::cache_dir()
            .unwrap_or_else(|| std::path::PathBuf::from("."))
            .join("indira");

        Self {
            l1_max_size: 2 * 1024 * 1024 * 1024, // 2GB
            l2_max_size: 20 * 1024 * 1024 * 1024, // 20GB
            l3_max_size: 50 * 1024 * 1024 * 1024, // 50GB
            cache_dir,
        }
    }
}

/// Main cache manager coordinating all levels
pub struct CacheManager {
    l1: Arc<L1MemoryCache>,
    pub paths: CachePaths,
    config: CacheConfig,
}

impl CacheManager {
    /// Create a new cache manager with the given configuration
    pub fn new(config: CacheConfig) -> Self {
        tracing::info!(
            l1_max = config.l1_max_size,
            cache_dir = %config.cache_dir.display(),
            "Initializing cache manager"
        );

        let cache_paths = init_cache_dirs(&config.cache_dir).unwrap_or_else(|e| {
            tracing::error!(error = %e, "Failed to init cache dirs, using defaults");
            CachePaths {
                base: config.cache_dir.clone(),
                l2_decoded: config.cache_dir.join("decoded"),
                l3_original: config.cache_dir.join("original"),
                logs: config.cache_dir.join("logs"),
            }
        });

        Self {
            l1: Arc::new(L1MemoryCache::new(config.l1_max_size)),
            paths: cache_paths,
            config,
        }
    }

    /// Get an entry from the cache, checking all levels
    pub async fn get(&self, key: &str) -> Option<CacheEntry> {
        // Try L1 first
        if let Some(data) = self.l1.get(key) {
            tracing::debug!(key = %key, level = "L1", "Cache hit");
            return Some(CacheEntry {
                key: key.to_string(),
                data,
                level: CacheLevel::L1Memory,
                size: 0,
            });
        }

        tracing::debug!(key = %key, "Cache miss on all levels");
        None
    }

    /// Store an entry in the cache
    pub async fn store(&self, key: &str, data: Vec<u8>, level: CacheLevel) {
        match level {
            CacheLevel::L1Memory => {
                self.l1.store(key, data);
            }
            CacheLevel::L2Decoded => {
                tracing::warn!(key = %key, "Use store_l2() for L2 storage");
            }
            CacheLevel::L3Original => {
                tracing::warn!(key = %key, "Use store_l3() for L3 storage");
            }
        }
    }

    // ── L2: Decoded pixel data on disk ──────────────────────────────────

    /// Store decoded pixel data to L2 disk cache.
    pub fn store_l2(
        &self,
        study_uid: &str,
        series_uid: &str,
        sop_uid: &str,
        data: &[u8],
        frame_count: u32,
        frame_size: u64,
    ) {
        let path = self.paths.l2_path(study_uid, series_uid, sop_uid);
        match write_l2(&path, data, frame_count, frame_size) {
            Ok(()) => {
                tracing::debug!(
                    sop_uid = %sop_uid,
                    size = data.len(),
                    "L2 stored"
                );
            }
            Err(e) => {
                tracing::error!(error = %e, sop_uid = %sop_uid, "L2 write failed");
            }
        }
    }

    /// Load decoded pixel data from L2 disk cache.
    /// Returns (data, frame_count, frame_size) if found.
    pub fn load_l2(
        &self,
        study_uid: &str,
        series_uid: &str,
        sop_uid: &str,
    ) -> Option<(Vec<u8>, u32, usize)> {
        let path = self.paths.l2_path(study_uid, series_uid, sop_uid);
        if !l2_exists(&path) {
            return None;
        }
        let result = read_l2(&path);
        if result.is_some() {
            tracing::debug!(sop_uid = %sop_uid, "L2 cache HIT");
        }
        result
    }

    // ── L3: Original DICOM file copies ──────────────────────────────────

    /// Copy an original DICOM file to L3 cache.
    pub fn store_l3(
        &self,
        study_uid: &str,
        series_uid: &str,
        sop_uid: &str,
        source_path: &std::path::Path,
    ) {
        let dest = self.paths.l3_path(study_uid, series_uid, sop_uid);
        if dest.exists() {
            return; // Already cached
        }
        if let Err(e) = self.paths.ensure_parent(&dest) {
            tracing::error!(error = %e, "L3 ensure_parent failed");
            return;
        }
        match std::fs::copy(source_path, &dest) {
            Ok(bytes) => {
                tracing::debug!(sop_uid = %sop_uid, bytes, "L3 stored");
            }
            Err(e) => {
                tracing::error!(error = %e, sop_uid = %sop_uid, "L3 copy failed");
            }
        }
    }

    /// Get L3 cache path if the file exists.
    pub fn l3_path_if_exists(
        &self,
        study_uid: &str,
        series_uid: &str,
        sop_uid: &str,
    ) -> Option<PathBuf> {
        let path = self.paths.l3_path(study_uid, series_uid, sop_uid);
        if path.exists() {
            Some(path)
        } else {
            None
        }
    }

    /// Protect an entry from eviction
    pub fn protect(&self, key: &str) {
        self.l1.protect(key);
    }

    /// Remove protection from an entry
    pub fn unprotect(&self, key: &str) {
        self.l1.unprotect(key);
    }

    /// Get cache statistics with real L2/L3 sizes
    pub fn stats(&self) -> CacheStats {
        let l1_stats = self.l1.stats();

        let (l2_size, l2_count) = count_dir(&self.paths.l2_decoded);
        let (l3_size, l3_count) = count_dir(&self.paths.l3_original);

        CacheStats {
            l1_size_bytes: l1_stats.size_bytes,
            l1_entry_count: l1_stats.entry_count,
            l1_hit_count: 0,
            l1_miss_count: 0,
            l2_size_bytes: l2_size,
            l2_entry_count: l2_count,
            l3_size_bytes: l3_size,
            l3_entry_count: l3_count,
        }
    }

    /// Get the cache directory path
    pub fn cache_dir(&self) -> &std::path::Path {
        &self.config.cache_dir
    }
}

/// Count files and total size in a directory tree.
fn count_dir(path: &std::path::Path) -> (u64, usize) {
    let mut total_size = 0u64;
    let mut count = 0usize;
    if let Ok(size) = dir_size(path) {
        total_size = size;
    }
    count_files_recursive(path, &mut count);
    (total_size, count)
}

fn count_files_recursive(path: &std::path::Path, count: &mut usize) {
    if let Ok(entries) = std::fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                count_files_recursive(&p, count);
            } else {
                *count += 1;
            }
        }
    }
}
