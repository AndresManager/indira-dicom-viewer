use dicom::object::open_file;
use dicom::dictionary_std::tags;
use std::env;

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 2 {
        eprintln!("Usage: analyze_dicom <path>");
        return;
    }

    let path = &args[1];
    println!("Analyzing: {}", path);
    println!("{}", "=".repeat(80));

    let obj = match open_file(path) {
        Ok(o) => o,
        Err(e) => {
            eprintln!("Error opening file: {}", e);
            return;
        }
    };

    // Key tags for mammography analysis
    let important_tags = [
        (tags::MODALITY, "Modality"),
        (tags::ROWS, "Rows"),
        (tags::COLUMNS, "Columns"),
        (tags::BITS_ALLOCATED, "Bits Allocated"),
        (tags::BITS_STORED, "Bits Stored"),
        (tags::HIGH_BIT, "High Bit"),
        (tags::PIXEL_REPRESENTATION, "Pixel Representation"),
        (tags::SAMPLES_PER_PIXEL, "Samples Per Pixel"),
        (tags::PHOTOMETRIC_INTERPRETATION, "Photometric Interpretation"),
        (tags::WINDOW_CENTER, "Window Center"),
        (tags::WINDOW_WIDTH, "Window Width"),
        (tags::RESCALE_SLOPE, "Rescale Slope"),
        (tags::RESCALE_INTERCEPT, "Rescale Intercept"),
        (tags::NUMBER_OF_FRAMES, "Number of Frames"),
        (tags::PLANAR_CONFIGURATION, "Planar Configuration"),
        (tags::IMAGE_ORIENTATION_PATIENT, "Image Orientation Patient"),
        (tags::IMAGE_POSITION_PATIENT, "Image Position Patient"),
        (tags::PIXEL_SPACING, "Pixel Spacing"),
        (tags::IMAGER_PIXEL_SPACING, "Imager Pixel Spacing"),
        (tags::SOP_CLASS_UID, "SOP Class UID"),
        (tags::TRANSFER_SYNTAX_UID, "Transfer Syntax UID"),
        (tags::PRESENTATION_LUT_SHAPE, "Presentation LUT Shape"),
        (tags::VOILUT_FUNCTION, "VOI LUT Function"),
    ];

    println!("\n== KEY DICOM TAGS ==\n");

    for (tag, name) in &important_tags {
        if let Some(elem) = obj.element_opt(*tag).ok().flatten() {
            let value = elem.value().to_str().unwrap_or_default();
            println!("{:30} ({:04X},{:04X}): {}", name, tag.group(), tag.element(), value);
        }
    }

    // Check for Frame Increment Pointer
    println!("\n== MULTI-FRAME INFO ==\n");

    if let Some(elem) = obj.element_opt(tags::FRAME_INCREMENT_POINTER).ok().flatten() {
        println!("Frame Increment Pointer: {:?}", elem.value());
    }

    if let Some(elem) = obj.element_opt(tags::FRAME_TIME).ok().flatten() {
        println!("Frame Time: {:?}", elem.value());
    }

    if let Some(elem) = obj.element_opt(tags::FRAME_TIME_VECTOR).ok().flatten() {
        println!("Frame Time Vector: {:?}", elem.value());
    }

    // Look for Breast-specific tags
    println!("\n== BREAST/MAMMO SPECIFIC ==\n");

    // (0018,0060) KVP
    if let Some(elem) = obj.element_opt(dicom::core::Tag(0x0018, 0x0060)).ok().flatten() {
        println!("KVP: {:?}", elem.value());
    }

    // (0018,1164) Imager Pixel Spacing
    if let Some(elem) = obj.element_opt(dicom::core::Tag(0x0018, 0x1164)).ok().flatten() {
        println!("Imager Pixel Spacing: {:?}", elem.value());
    }

    // (0018,11A2) Compression Force
    if let Some(elem) = obj.element_opt(dicom::core::Tag(0x0018, 0x11A2)).ok().flatten() {
        println!("Compression Force: {:?}", elem.value());
    }

    // (0020,0062) Image Laterality
    if let Some(elem) = obj.element_opt(dicom::core::Tag(0x0020, 0x0062)).ok().flatten() {
        println!("Image Laterality: {:?}", elem.value());
    }

    // (0028,0004) Photometric Interpretation
    if let Some(elem) = obj.element_opt(dicom::core::Tag(0x0028, 0x0004)).ok().flatten() {
        println!("Photometric Interpretation: {:?}", elem.value());
    }

    // (0028,1050) Window Center (with all values)
    if let Some(elem) = obj.element_opt(dicom::core::Tag(0x0028, 0x1050)).ok().flatten() {
        println!("Window Center (raw): {:?}", elem.value());
    }

    // (0028,1051) Window Width (with all values)
    if let Some(elem) = obj.element_opt(dicom::core::Tag(0x0028, 0x1051)).ok().flatten() {
        println!("Window Width (raw): {:?}", elem.value());
    }

    // (0028,1052) Rescale Intercept
    if let Some(elem) = obj.element_opt(dicom::core::Tag(0x0028, 0x1052)).ok().flatten() {
        println!("Rescale Intercept: {:?}", elem.value());
    }

    // (0028,1053) Rescale Slope
    if let Some(elem) = obj.element_opt(dicom::core::Tag(0x0028, 0x1053)).ok().flatten() {
        println!("Rescale Slope: {:?}", elem.value());
    }

    // VOI LUT Sequence (0028,3010)
    if let Some(elem) = obj.element_opt(dicom::core::Tag(0x0028, 0x3010)).ok().flatten() {
        println!("VOI LUT Sequence present: {:?}", elem.value());
    }

    // Check pixel data info
    println!("\n== PIXEL DATA ANALYSIS ==\n");

    let rows: u32 = obj.element(tags::ROWS)
        .ok()
        .and_then(|e| e.value().uint16().ok())
        .unwrap_or(0) as u32;
    let cols: u32 = obj.element(tags::COLUMNS)
        .ok()
        .and_then(|e| e.value().uint16().ok())
        .unwrap_or(0) as u32;
    let bits: u32 = obj.element(tags::BITS_ALLOCATED)
        .ok()
        .and_then(|e| e.value().uint16().ok())
        .unwrap_or(0) as u32;
    let frames: u32 = obj.element(tags::NUMBER_OF_FRAMES)
        .ok()
        .and_then(|e| e.value().to_str().ok())
        .and_then(|s| s.trim().parse().ok())
        .unwrap_or(1);
    let samples: u32 = obj.element(tags::SAMPLES_PER_PIXEL)
        .ok()
        .and_then(|e| e.value().uint16().ok())
        .unwrap_or(1) as u32;

    println!("Image dimensions: {} x {} (rows x cols)", rows, cols);
    println!("Aspect ratio: {:.3}", cols as f64 / rows as f64);
    println!("Bits allocated: {}", bits);
    println!("Number of frames: {}", frames);
    println!("Samples per pixel: {}", samples);

    let expected_size = (rows * cols * bits / 8 * frames * samples) as usize;
    println!("Expected pixel data size: {} bytes ({:.2} MB)", expected_size, expected_size as f64 / 1024.0 / 1024.0);

    // Get actual pixel data size
    if let Some(elem) = obj.element_opt(tags::PIXEL_DATA).ok().flatten() {
        let data_len = match elem.value() {
            dicom::core::DicomValue::Primitive(p) => p.to_bytes().len(),
            dicom::core::DicomValue::PixelSequence(seq) => {
                seq.fragments().iter().map(|f| f.len()).sum()
            }
            _ => 0,
        };
        println!("Actual pixel data size: {} bytes ({:.2} MB)", data_len, data_len as f64 / 1024.0 / 1024.0);

        if data_len != expected_size && data_len > 0 {
            println!("INFO: Size differs from uncompressed estimate (may be compressed)");
        }
    }

    println!("\n{}", "=".repeat(80));
}
