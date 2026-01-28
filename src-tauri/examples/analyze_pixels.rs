use dicom::object::open_file;
use dicom::dictionary_std::tags;
use dicom_pixeldata::PixelDecoder;

fn main() {
    let path = "/Users/andresanayaisaza/Desktop/Indira-Visor/DicomImages/Estudios/ Serie /12.DCM";
    let obj = open_file(path).unwrap();

    let rows: usize = obj.element(tags::ROWS).unwrap().to_int::<u16>().unwrap() as usize;
    let cols: usize = obj.element(tags::COLUMNS).unwrap().to_int::<u16>().unwrap() as usize;
    let bits_stored: u16 = obj.element(tags::BITS_STORED).unwrap().to_int().unwrap();
    let high_bit: u16 = obj.element(tags::HIGH_BIT).unwrap().to_int().unwrap();

    println!("Rows: {}, Cols: {}", rows, cols);
    println!("Bits Stored: {}, High Bit: {}", bits_stored, high_bit);

    // Decode pixel data
    let pixel_data = obj.decode_pixel_data().unwrap();
    let data = pixel_data.data();

    println!("Total decoded data size: {} bytes", data.len());

    // Extract first frame as u16 values
    let frame_size = rows * cols * 2; // 2 bytes per pixel
    println!("Frame size: {} bytes", frame_size);

    let frame_data = &data[0..frame_size.min(data.len())];

    let mut values: Vec<u16> = Vec::with_capacity(rows * cols);
    for chunk in frame_data.chunks_exact(2) {
        let val = u16::from_le_bytes([chunk[0], chunk[1]]);
        values.push(val);
    }

    // Statistics
    let min_val = *values.iter().min().unwrap_or(&0);
    let max_val = *values.iter().max().unwrap_or(&0);
    let sum: u64 = values.iter().map(|&v| v as u64).sum();
    let mean = if values.is_empty() { 0.0 } else { sum as f64 / values.len() as f64 };

    // Percentiles
    let mut sorted = values.clone();
    sorted.sort();
    let p1 = sorted.get(sorted.len() / 100).copied().unwrap_or(0);
    let p5 = sorted.get(sorted.len() * 5 / 100).copied().unwrap_or(0);
    let p50 = sorted.get(sorted.len() / 2).copied().unwrap_or(0);
    let p95 = sorted.get(sorted.len() * 95 / 100).copied().unwrap_or(0);
    let p99 = sorted.get(sorted.len() * 99 / 100).copied().unwrap_or(0);

    println!("\n== PIXEL STATISTICS (Frame 0) ==");
    println!("Pixel count: {}", values.len());
    println!("Min: {}, Max: {}, Mean: {:.1}", min_val, max_val, mean);
    println!("P1: {}, P5: {}, P50 (median): {}, P95: {}, P99: {}", p1, p5, p50, p95, p99);
    println!("Theoretical max for 12-bit: 4095");

    // Histogram buckets (256 values each for 12-bit)
    println!("\nHistogram (0-4095 in 16 buckets of 256 values each):");
    let mut hist = [0u32; 16];
    for &v in &values {
        let bucket = (v as usize / 256).min(15);
        hist[bucket] += 1;
    }

    for (i, count) in hist.iter().enumerate() {
        let range_start = i * 256;
        let range_end = range_start + 255;
        let pct = *count as f64 / values.len() as f64 * 100.0;
        let bar = "#".repeat((pct).min(50.0) as usize);
        println!("{:4}-{:4}: {:7} ({:5.1}%) {}", range_start, range_end, count, pct, bar);
    }

    // Check what values fall in typical mammography window
    let wl_center = 2100.0;
    let wl_width = 614.0;
    let wl_min = wl_center - wl_width / 2.0;
    let wl_max = wl_center + wl_width / 2.0;

    let in_window = values.iter().filter(|&&v| (v as f64) >= wl_min && (v as f64) <= wl_max).count();
    println!("\nWith W/L {}/{}: {:.1}% of pixels in window ({:.0}-{:.0})",
             wl_width, wl_center,
             in_window as f64 / values.len() as f64 * 100.0,
             wl_min, wl_max);
}
