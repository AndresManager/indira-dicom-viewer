//! Cache Paths and Directory Management
//!
//! Handles creation and management of cache directory structure.

use std::path::{Path, PathBuf};
use std::io;

/// Default cache directory structure
///
/// macOS: ~/Library/Caches/Indira/
/// Windows: %LOCALAPPDATA%/Indira/cache/
/// Linux: ~/.cache/Indira/
pub fn default_cache_dir() -> PathBuf {
    dirs::cache_dir()
        .unwrap_or_else(|| PathBuf::from(".cache"))
        .join("Indira")
}

/// Get the L2 decoded cache directory
pub fn l2_cache_dir(base: &Path) -> PathBuf {
    base.join("decoded")
}

/// Get the L3 original cache directory
pub fn l3_cache_dir(base: &Path) -> PathBuf {
    base.join("original")
}

/// Get the cache path for a specific instance (L2 decoded)
/// Structure: decoded/{study_uid}/{series_uid}/{sop_uid}.raw
pub fn l2_instance_path(base: &Path, study_uid: &str, series_uid: &str, sop_uid: &str) -> PathBuf {
    l2_cache_dir(base)
        .join(sanitize_uid(study_uid))
        .join(sanitize_uid(series_uid))
        .join(format!("{}.raw", sanitize_uid(sop_uid)))
}

/// Get the cache path for a specific instance (L3 original)
/// Structure: original/{study_uid}/{series_uid}/{sop_uid}.dcm
pub fn l3_instance_path(base: &Path, study_uid: &str, series_uid: &str, sop_uid: &str) -> PathBuf {
    l3_cache_dir(base)
        .join(sanitize_uid(study_uid))
        .join(sanitize_uid(series_uid))
        .join(format!("{}.dcm", sanitize_uid(sop_uid)))
}

/// Initialize cache directory structure
pub fn init_cache_dirs(base: &Path) -> io::Result<CachePaths> {
    let l2_dir = l2_cache_dir(base);
    let l3_dir = l3_cache_dir(base);
    let logs_dir = base.join("logs");

    tracing::info!(base = %base.display(), "Initializing cache directories");

    // Create directories with proper permissions
    create_dir_secure(&l2_dir)?;
    create_dir_secure(&l3_dir)?;
    create_dir_secure(&logs_dir)?;

    tracing::info!(
        l2 = %l2_dir.display(),
        l3 = %l3_dir.display(),
        "Cache directories created"
    );

    Ok(CachePaths {
        base: base.to_path_buf(),
        l2_decoded: l2_dir,
        l3_original: l3_dir,
        logs: logs_dir,
    })
}

/// Create directory with secure permissions (0700 on Unix)
fn create_dir_secure(path: &Path) -> io::Result<()> {
    std::fs::create_dir_all(path)?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = std::fs::metadata(path)?.permissions();
        perms.set_mode(0o700);
        std::fs::set_permissions(path, perms)?;
    }

    Ok(())
}

/// Sanitize UID for safe filesystem use
fn sanitize_uid(uid: &str) -> String {
    uid.replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_")
}

/// Calculate total size of a directory recursively
pub fn dir_size(path: &Path) -> io::Result<u64> {
    let mut total = 0;

    if path.is_dir() {
        for entry in std::fs::read_dir(path)? {
            let entry = entry?;
            let path = entry.path();
            if path.is_dir() {
                total += dir_size(&path)?;
            } else {
                total += entry.metadata()?.len();
            }
        }
    }

    Ok(total)
}

/// Clean up old cache files based on last access time
pub fn cleanup_old_files(path: &Path, max_age_days: u32) -> io::Result<CleanupStats> {
    let mut stats = CleanupStats::default();
    let cutoff = std::time::SystemTime::now()
        - std::time::Duration::from_secs(max_age_days as u64 * 24 * 60 * 60);

    cleanup_recursive(path, cutoff, &mut stats)?;

    tracing::info!(
        files_deleted = stats.files_deleted,
        bytes_freed = stats.bytes_freed,
        "Cache cleanup completed"
    );

    Ok(stats)
}

fn cleanup_recursive(
    path: &Path,
    cutoff: std::time::SystemTime,
    stats: &mut CleanupStats,
) -> io::Result<()> {
    if !path.is_dir() {
        return Ok(());
    }

    for entry in std::fs::read_dir(path)? {
        let entry = entry?;
        let path = entry.path();

        if path.is_dir() {
            cleanup_recursive(&path, cutoff, stats)?;
            // Remove empty directories
            if std::fs::read_dir(&path)?.next().is_none() {
                std::fs::remove_dir(&path)?;
                stats.dirs_deleted += 1;
            }
        } else {
            let metadata = entry.metadata()?;
            let accessed = metadata.accessed().unwrap_or(metadata.modified()?);

            if accessed < cutoff {
                let size = metadata.len();
                std::fs::remove_file(&path)?;
                stats.files_deleted += 1;
                stats.bytes_freed += size;
            }
        }
    }

    Ok(())
}

/// Cache paths structure
#[derive(Debug, Clone)]
pub struct CachePaths {
    pub base: PathBuf,
    pub l2_decoded: PathBuf,
    pub l3_original: PathBuf,
    pub logs: PathBuf,
}

impl CachePaths {
    /// Get path for L2 instance
    pub fn l2_path(&self, study_uid: &str, series_uid: &str, sop_uid: &str) -> PathBuf {
        l2_instance_path(&self.base, study_uid, series_uid, sop_uid)
    }

    /// Get path for L3 instance
    pub fn l3_path(&self, study_uid: &str, series_uid: &str, sop_uid: &str) -> PathBuf {
        l3_instance_path(&self.base, study_uid, series_uid, sop_uid)
    }

    /// Ensure parent directories exist for a path
    pub fn ensure_parent(&self, path: &Path) -> io::Result<()> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        Ok(())
    }
}

/// Statistics from cleanup operation
#[derive(Debug, Default)]
pub struct CleanupStats {
    pub files_deleted: u64,
    pub dirs_deleted: u64,
    pub bytes_freed: u64,
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn test_init_cache_dirs() {
        let temp = TempDir::new().unwrap();
        let paths = init_cache_dirs(temp.path()).unwrap();

        assert!(paths.l2_decoded.exists());
        assert!(paths.l3_original.exists());
        assert!(paths.logs.exists());
    }

    #[test]
    fn test_instance_paths() {
        let base = PathBuf::from("/cache");
        let study = "1.2.3.4";
        let series = "1.2.3.4.5";
        let sop = "1.2.3.4.5.6";

        let l2 = l2_instance_path(&base, study, series, sop);
        let l3 = l3_instance_path(&base, study, series, sop);

        assert!(l2.to_string_lossy().contains("decoded"));
        assert!(l2.to_string_lossy().ends_with(".raw"));
        assert!(l3.to_string_lossy().contains("original"));
        assert!(l3.to_string_lossy().ends_with(".dcm"));
    }

    #[test]
    fn test_sanitize_uid() {
        assert_eq!(sanitize_uid("1.2.3.4"), "1.2.3.4");
        assert_eq!(sanitize_uid("1/2\\3:4"), "1_2_3_4");
    }
}
