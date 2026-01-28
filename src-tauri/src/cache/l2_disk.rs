//! L2 Disk Cache — Decoded Pixel Data
//!
//! Binary format for fast persistence of decoded pixel data:
//!   [8 bytes: magic "INDIRAL2"]
//!   [4 bytes: version u32 LE = 1]
//!   [4 bytes: frame_count u32 LE]
//!   [8 bytes: frame_size u64 LE]
//!   [8 bytes: data_length u64 LE]
//!   [data_length bytes: raw pixel data]

use std::io::{self, Read, Write};
use std::path::Path;

const MAGIC: &[u8; 8] = b"INDIRAL2";
const VERSION: u32 = 1;
const HEADER_SIZE: usize = 8 + 4 + 4 + 8 + 8; // 32 bytes

/// Write decoded pixel data to an L2 cache file.
/// Uses atomic rename (.tmp → .raw) to prevent partial reads.
pub fn write_l2(
    path: &Path,
    data: &[u8],
    frame_count: u32,
    frame_size: u64,
) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let tmp_path = path.with_extension("tmp");
    let data_length = data.len() as u64;

    let mut file = std::fs::File::create(&tmp_path)?;
    file.write_all(MAGIC)?;
    file.write_all(&VERSION.to_le_bytes())?;
    file.write_all(&frame_count.to_le_bytes())?;
    file.write_all(&frame_size.to_le_bytes())?;
    file.write_all(&data_length.to_le_bytes())?;
    file.write_all(data)?;
    file.sync_all()?;
    drop(file);

    std::fs::rename(&tmp_path, path)?;
    Ok(())
}

/// Read decoded pixel data from an L2 cache file.
/// Returns (data, frame_count, frame_size) or None on any error.
pub fn read_l2(path: &Path) -> Option<(Vec<u8>, u32, usize)> {
    let mut file = std::fs::File::open(path).ok()?;

    let mut header = [0u8; HEADER_SIZE];
    file.read_exact(&mut header).ok()?;

    // Validate magic
    if &header[0..8] != MAGIC {
        tracing::warn!(path = %path.display(), "L2 cache: invalid magic");
        return None;
    }

    // Validate version
    let version = u32::from_le_bytes(header[8..12].try_into().ok()?);
    if version != VERSION {
        tracing::warn!(path = %path.display(), version, "L2 cache: unsupported version");
        return None;
    }

    let frame_count = u32::from_le_bytes(header[12..16].try_into().ok()?);
    let frame_size = u64::from_le_bytes(header[16..24].try_into().ok()?);
    let data_length = u64::from_le_bytes(header[24..32].try_into().ok()?);

    let mut data = vec![0u8; data_length as usize];
    file.read_exact(&mut data).ok()?;

    Some((data, frame_count, frame_size as usize))
}

/// Check if an L2 cache file exists.
pub fn l2_exists(path: &Path) -> bool {
    path.exists()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn test_write_read_l2() {
        let tmp = TempDir::new().unwrap();
        let path = tmp.path().join("test.raw");

        let data = vec![1u8, 2, 3, 4, 5, 6, 7, 8];
        write_l2(&path, &data, 2, 4).unwrap();

        let (read_data, frame_count, frame_size) = read_l2(&path).unwrap();
        assert_eq!(read_data, data);
        assert_eq!(frame_count, 2);
        assert_eq!(frame_size, 4);
    }

    #[test]
    fn test_l2_exists() {
        let tmp = TempDir::new().unwrap();
        let path = tmp.path().join("test.raw");
        assert!(!l2_exists(&path));

        write_l2(&path, &[0u8; 10], 1, 10).unwrap();
        assert!(l2_exists(&path));
    }

    #[test]
    fn test_invalid_magic() {
        let tmp = TempDir::new().unwrap();
        let path = tmp.path().join("bad.raw");
        std::fs::write(&path, b"WRONGMAGIC000000000000000000000000").unwrap();
        assert!(read_l2(&path).is_none());
    }
}
