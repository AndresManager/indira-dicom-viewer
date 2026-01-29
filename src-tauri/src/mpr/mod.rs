//! MPR (Multiplanar Reconstruction) Module
//!
//! Handles volume construction and slice reconstruction for CT/MR series.

use crate::dicom::{extract_pixel_data, PixelDataResult};
use crate::state::LoadedInstance;

/// 3D Volume data structure for MPR reconstruction
#[derive(Debug)]
pub struct VolumeData {
    /// Raw voxel data as i16 (after rescale), ordered by Z (slice)
    pub data: Vec<i16>,
    /// Volume dimensions [columns, rows, slices]
    pub dimensions: [usize; 3],
    /// Voxel spacing in mm [column_spacing, row_spacing, slice_spacing]
    pub spacing: [f64; 3],
    /// Volume origin (first slice image_position) [x, y, z]
    pub origin: [f64; 3],
    /// Direction cosines (row and column vectors)
    pub direction: [[f64; 3]; 2],
    /// Rescale slope for converting to HU
    pub rescale_slope: f64,
    /// Rescale intercept for converting to HU
    pub rescale_intercept: f64,
}

/// Slice plane definition for MPR reconstruction
#[derive(Debug, Clone)]
pub struct SlicePlane {
    /// Center point of the slice in world coordinates [x, y, z]
    pub center: [f64; 3],
    /// Normal vector of the slice plane
    pub normal: [f64; 3],
    /// Up vector for orientation
    pub up: [f64; 3],
    /// Output slice width in pixels
    pub width: usize,
    /// Output slice height in pixels
    pub height: usize,
    /// Pixel spacing for the reconstructed slice in mm
    pub pixel_spacing: f64,
}

/// Orientation type for standard MPR views
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MprOrientation {
    Axial,
    Sagittal,
    Coronal,
}

impl VolumeData {
    /// Build a volume from a series of sorted instances
    ///
    /// Instances must be sorted by slice location/position before calling.
    /// Returns None if the series is not suitable for MPR (< 3 slices, missing position data, etc.)
    pub fn from_instances(
        instances: &[LoadedInstance],
        pixel_cache: &dashmap::DashMap<String, std::sync::Arc<PixelDataResult>>,
    ) -> Result<Self, String> {
        if instances.len() < 3 {
            return Err("MPR requires at least 3 slices".to_string());
        }

        // Check that all instances have image_position
        let first = instances.first().unwrap();
        let last = instances.last().unwrap();

        let first_pos = first.image_position
            .ok_or("First slice missing image_position")?;
        let last_pos = last.image_position
            .ok_or("Last slice missing image_position")?;

        let orientation = first.image_orientation
            .ok_or("Missing image_orientation")?;

        let pixel_spacing = first.pixel_spacing
            .ok_or("Missing pixel_spacing")?;

        let rows = first.rows as usize;
        let cols = first.columns as usize;
        let num_slices = instances.len();

        // Calculate slice spacing from positions
        let slice_vec = [
            last_pos[0] - first_pos[0],
            last_pos[1] - first_pos[1],
            last_pos[2] - first_pos[2],
        ];
        let total_dist = (slice_vec[0].powi(2) + slice_vec[1].powi(2) + slice_vec[2].powi(2)).sqrt();
        let slice_spacing = if num_slices > 1 {
            total_dist / (num_slices - 1) as f64
        } else {
            first.slice_thickness.unwrap_or(1.0)
        };

        // Allocate volume buffer
        let volume_size = cols * rows * num_slices;
        let mut data: Vec<i16> = vec![0; volume_size];

        // Load each slice into the volume
        for (slice_idx, instance) in instances.iter().enumerate() {
            let pixel_data = Self::get_pixel_data(instance, pixel_cache)?;

            // Convert raw bytes to i16 based on bits_allocated
            let slice_data = Self::bytes_to_i16(
                &pixel_data.data,
                instance.bits_allocated,
                instance.pixel_representation,
            );

            // Copy slice data into volume
            let offset = slice_idx * cols * rows;
            let slice_len = (cols * rows).min(slice_data.len());
            data[offset..offset + slice_len].copy_from_slice(&slice_data[..slice_len]);
        }

        // Direction cosines: row and column vectors
        let direction = [
            [orientation[0], orientation[1], orientation[2]], // Row direction
            [orientation[3], orientation[4], orientation[5]], // Column direction
        ];

        Ok(VolumeData {
            data,
            dimensions: [cols, rows, num_slices],
            spacing: [pixel_spacing.1, pixel_spacing.0, slice_spacing], // col, row, slice
            origin: first_pos,
            direction,
            rescale_slope: first.rescale_slope,
            rescale_intercept: first.rescale_intercept,
        })
    }

    /// Get pixel data for an instance (from cache or file)
    fn get_pixel_data(
        instance: &LoadedInstance,
        pixel_cache: &dashmap::DashMap<String, std::sync::Arc<PixelDataResult>>,
    ) -> Result<std::sync::Arc<PixelDataResult>, String> {
        // Check cache first
        if let Some(cached) = pixel_cache.get(&instance.sop_uid) {
            return Ok(cached.clone());
        }

        // Load from file
        let file_path = instance.file_path.as_ref()
            .ok_or_else(|| format!("No file path for instance {}", instance.sop_uid))?;

        let pixel_data = extract_pixel_data(file_path)?;
        let arc = std::sync::Arc::new(pixel_data);

        // Cache it
        pixel_cache.insert(instance.sop_uid.clone(), arc.clone());

        Ok(arc)
    }

    /// Convert raw bytes to i16 based on bits_allocated and pixel_representation
    fn bytes_to_i16(bytes: &[u8], bits_allocated: u16, pixel_representation: u16) -> Vec<i16> {
        match bits_allocated {
            8 => {
                if pixel_representation == 0 {
                    // Unsigned 8-bit
                    bytes.iter().map(|&b| b as i16).collect()
                } else {
                    // Signed 8-bit
                    bytes.iter().map(|&b| b as i8 as i16).collect()
                }
            }
            16 => {
                let mut result = Vec::with_capacity(bytes.len() / 2);
                for chunk in bytes.chunks_exact(2) {
                    let value = i16::from_le_bytes([chunk[0], chunk[1]]);
                    result.push(value);
                }
                result
            }
            _ => {
                // Fallback: treat as 16-bit
                let mut result = Vec::with_capacity(bytes.len() / 2);
                for chunk in bytes.chunks_exact(2) {
                    let value = i16::from_le_bytes([chunk[0], chunk[1]]);
                    result.push(value);
                }
                result
            }
        }
    }

    /// Sample the volume at a world coordinate using trilinear interpolation
    /// Returns the interpolated value in raw units (before rescale)
    pub fn sample(&self, world_x: f64, world_y: f64, world_z: f64) -> f64 {
        // Convert world coordinates to voxel coordinates
        let voxel = self.world_to_voxel(world_x, world_y, world_z);

        // Trilinear interpolation
        self.sample_voxel(voxel[0], voxel[1], voxel[2])
    }

    /// Convert world coordinates to voxel coordinates
    fn world_to_voxel(&self, wx: f64, wy: f64, wz: f64) -> [f64; 3] {
        // Offset from origin
        let dx = wx - self.origin[0];
        let dy = wy - self.origin[1];
        let dz = wz - self.origin[2];

        // Row and column direction vectors
        let row_dir = self.direction[0];
        let col_dir = self.direction[1];

        // Calculate slice direction (cross product of row and col)
        let slice_dir = [
            row_dir[1] * col_dir[2] - row_dir[2] * col_dir[1],
            row_dir[2] * col_dir[0] - row_dir[0] * col_dir[2],
            row_dir[0] * col_dir[1] - row_dir[1] * col_dir[0],
        ];

        // Project onto each axis
        let vx = (dx * row_dir[0] + dy * row_dir[1] + dz * row_dir[2]) / self.spacing[0];
        let vy = (dx * col_dir[0] + dy * col_dir[1] + dz * col_dir[2]) / self.spacing[1];
        let vz = (dx * slice_dir[0] + dy * slice_dir[1] + dz * slice_dir[2]) / self.spacing[2];

        [vx, vy, vz]
    }

    /// Sample at voxel coordinates using trilinear interpolation
    fn sample_voxel(&self, vx: f64, vy: f64, vz: f64) -> f64 {
        let (cols, rows, slices) = (
            self.dimensions[0] as f64,
            self.dimensions[1] as f64,
            self.dimensions[2] as f64,
        );

        // Clamp to valid range
        let vx = vx.clamp(0.0, cols - 1.0);
        let vy = vy.clamp(0.0, rows - 1.0);
        let vz = vz.clamp(0.0, slices - 1.0);

        // Integer and fractional parts
        let x0 = vx.floor() as usize;
        let y0 = vy.floor() as usize;
        let z0 = vz.floor() as usize;

        let x1 = (x0 + 1).min(self.dimensions[0] - 1);
        let y1 = (y0 + 1).min(self.dimensions[1] - 1);
        let z1 = (z0 + 1).min(self.dimensions[2] - 1);

        let xd = vx - x0 as f64;
        let yd = vy - y0 as f64;
        let zd = vz - z0 as f64;

        // Get 8 corner values
        let c000 = self.get_voxel(x0, y0, z0) as f64;
        let c001 = self.get_voxel(x0, y0, z1) as f64;
        let c010 = self.get_voxel(x0, y1, z0) as f64;
        let c011 = self.get_voxel(x0, y1, z1) as f64;
        let c100 = self.get_voxel(x1, y0, z0) as f64;
        let c101 = self.get_voxel(x1, y0, z1) as f64;
        let c110 = self.get_voxel(x1, y1, z0) as f64;
        let c111 = self.get_voxel(x1, y1, z1) as f64;

        // Trilinear interpolation
        let c00 = c000 * (1.0 - xd) + c100 * xd;
        let c01 = c001 * (1.0 - xd) + c101 * xd;
        let c10 = c010 * (1.0 - xd) + c110 * xd;
        let c11 = c011 * (1.0 - xd) + c111 * xd;

        let c0 = c00 * (1.0 - yd) + c10 * yd;
        let c1 = c01 * (1.0 - yd) + c11 * yd;

        c0 * (1.0 - zd) + c1 * zd
    }

    /// Get a voxel value by index
    #[inline]
    fn get_voxel(&self, x: usize, y: usize, z: usize) -> i16 {
        let idx = z * self.dimensions[0] * self.dimensions[1]
            + y * self.dimensions[0]
            + x;
        self.data.get(idx).copied().unwrap_or(0)
    }

    /// Get volume bounds in world coordinates
    pub fn world_bounds(&self) -> ([f64; 3], [f64; 3]) {
        let (cols, rows, slices) = (
            self.dimensions[0] as f64,
            self.dimensions[1] as f64,
            self.dimensions[2] as f64,
        );

        let min = self.origin;

        // Calculate max corner
        let row_dir = self.direction[0];
        let col_dir = self.direction[1];
        let slice_dir = [
            row_dir[1] * col_dir[2] - row_dir[2] * col_dir[1],
            row_dir[2] * col_dir[0] - row_dir[0] * col_dir[2],
            row_dir[0] * col_dir[1] - row_dir[1] * col_dir[0],
        ];

        let max = [
            self.origin[0] + row_dir[0] * cols * self.spacing[0]
                + col_dir[0] * rows * self.spacing[1]
                + slice_dir[0] * slices * self.spacing[2],
            self.origin[1] + row_dir[1] * cols * self.spacing[0]
                + col_dir[1] * rows * self.spacing[1]
                + slice_dir[1] * slices * self.spacing[2],
            self.origin[2] + row_dir[2] * cols * self.spacing[0]
                + col_dir[2] * rows * self.spacing[1]
                + slice_dir[2] * slices * self.spacing[2],
        ];

        (min, max)
    }

    /// Get the center of the volume in world coordinates
    pub fn center(&self) -> [f64; 3] {
        let (min, max) = self.world_bounds();
        [
            (min[0] + max[0]) / 2.0,
            (min[1] + max[1]) / 2.0,
            (min[2] + max[2]) / 2.0,
        ]
    }
}

impl SlicePlane {
    /// Create a standard axial slice plane at a given Z position
    pub fn axial(z: f64, volume: &VolumeData) -> Self {
        let center = volume.center();
        Self {
            center: [center[0], center[1], z],
            normal: [0.0, 0.0, 1.0],
            up: [0.0, -1.0, 0.0], // Anterior up
            width: volume.dimensions[0],
            height: volume.dimensions[1],
            pixel_spacing: volume.spacing[0].min(volume.spacing[1]),
        }
    }

    /// Create a standard sagittal slice plane at a given X position
    pub fn sagittal(x: f64, volume: &VolumeData) -> Self {
        let center = volume.center();
        Self {
            center: [x, center[1], center[2]],
            normal: [1.0, 0.0, 0.0],
            up: [0.0, 0.0, 1.0], // Superior up
            width: volume.dimensions[1],
            height: volume.dimensions[2],
            pixel_spacing: volume.spacing[1].min(volume.spacing[2]),
        }
    }

    /// Create a standard coronal slice plane at a given Y position
    pub fn coronal(y: f64, volume: &VolumeData) -> Self {
        let center = volume.center();
        Self {
            center: [center[0], y, center[2]],
            normal: [0.0, 1.0, 0.0],
            up: [0.0, 0.0, 1.0], // Superior up
            width: volume.dimensions[0],
            height: volume.dimensions[2],
            pixel_spacing: volume.spacing[0].min(volume.spacing[2]),
        }
    }
}

/// Reconstruct a 2D slice from a volume given a slice plane
pub fn reconstruct_slice(volume: &VolumeData, plane: &SlicePlane) -> Vec<i16> {
    let mut slice = vec![0i16; plane.width * plane.height];

    // Calculate right vector (cross product of up and normal)
    let right = [
        plane.up[1] * plane.normal[2] - plane.up[2] * plane.normal[1],
        plane.up[2] * plane.normal[0] - plane.up[0] * plane.normal[2],
        plane.up[0] * plane.normal[1] - plane.up[1] * plane.normal[0],
    ];

    // Calculate starting corner (top-left of the slice)
    let half_width = (plane.width as f64 * plane.pixel_spacing) / 2.0;
    let half_height = (plane.height as f64 * plane.pixel_spacing) / 2.0;

    let start = [
        plane.center[0] - right[0] * half_width - plane.up[0] * half_height,
        plane.center[1] - right[1] * half_width - plane.up[1] * half_height,
        plane.center[2] - right[2] * half_width - plane.up[2] * half_height,
    ];

    // Sample each pixel
    for y in 0..plane.height {
        for x in 0..plane.width {
            let wx = start[0] + right[0] * (x as f64 * plane.pixel_spacing)
                + plane.up[0] * (y as f64 * plane.pixel_spacing);
            let wy = start[1] + right[1] * (x as f64 * plane.pixel_spacing)
                + plane.up[1] * (y as f64 * plane.pixel_spacing);
            let wz = start[2] + right[2] * (x as f64 * plane.pixel_spacing)
                + plane.up[2] * (y as f64 * plane.pixel_spacing);

            let value = volume.sample(wx, wy, wz);
            slice[y * plane.width + x] = value.round() as i16;
        }
    }

    slice
}

/// Check if a series is suitable for MPR reconstruction
pub fn is_mpr_capable(instances: &[LoadedInstance]) -> bool {
    if instances.len() < 3 {
        return false;
    }

    // Check that we have position data for all instances
    let has_position = instances.iter().all(|i| i.image_position.is_some());
    let has_orientation = instances.first().map(|i| i.image_orientation.is_some()).unwrap_or(false);
    let has_spacing = instances.first().map(|i| i.pixel_spacing.is_some()).unwrap_or(false);

    has_position && has_orientation && has_spacing
}

/// Sort instances by slice location for volume construction
pub fn sort_instances_by_position(instances: &mut [LoadedInstance]) {
    instances.sort_by(|a, b| {
        let pos_a = a.image_position.map(|p| p[2]).unwrap_or(0.0);
        let pos_b = b.image_position.map(|p| p[2]).unwrap_or(0.0);
        pos_a.partial_cmp(&pos_b).unwrap_or(std::cmp::Ordering::Equal)
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_mpr_capable() {
        // Empty series
        assert!(!is_mpr_capable(&[]));

        // Less than 3 slices
        let instances = vec![
            create_test_instance(Some([0.0, 0.0, 0.0])),
            create_test_instance(Some([0.0, 0.0, 1.0])),
        ];
        assert!(!is_mpr_capable(&instances));
    }

    fn create_test_instance(position: Option<[f64; 3]>) -> LoadedInstance {
        LoadedInstance {
            sop_uid: "test".to_string(),
            instance_number: Some(1),
            slice_location: position.map(|p| p[2]),
            rows: 512,
            columns: 512,
            bits_allocated: 16,
            bits_stored: 16,
            pixel_representation: 0,
            samples_per_pixel: 1,
            photometric_interpretation: "MONOCHROME2".to_string(),
            window_center: Some(40.0),
            window_width: Some(400.0),
            rescale_slope: 1.0,
            rescale_intercept: -1024.0,
            pixel_spacing: Some((0.5, 0.5)),
            number_of_frames: 1,
            file_path: None,
            image_position: position,
            image_orientation: Some([1.0, 0.0, 0.0, 0.0, 1.0, 0.0]),
            slice_thickness: Some(1.0),
        }
    }
}
