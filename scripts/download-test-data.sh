#!/bin/bash
set -e

TEST_DATA_DIR="tests/fixtures/dicom"
mkdir -p "$TEST_DATA_DIR"

echo "Downloading sample DICOM data for testing..."

# Download from public DICOM test server
# Note: These are placeholder URLs - replace with actual test data sources
# curl -L "https://example.com/sample-ct.dcm" -o "$TEST_DATA_DIR/sample-ct.dcm"

echo "Test data directory: $TEST_DATA_DIR"
echo "Add DICOM files to this directory for testing."
