#!/bin/bash
set -e

echo "Setting up Indira development environment..."

# Verify requirements
command -v rustc >/dev/null 2>&1 || { echo "Rust not installed"; exit 1; }
command -v node >/dev/null 2>&1 || { echo "Node.js not installed"; exit 1; }

# Install npm dependencies
echo "Installing npm dependencies..."
npm install

# Build Rust backend
echo "Building Rust backend..."
cd src-tauri && cargo build && cd ..

# Create data directories
echo "Creating data directories..."
mkdir -p ~/.indira/cache/decoded
mkdir -p ~/.indira/cache/original
mkdir -p ~/.indira/db
mkdir -p ~/.indira/logs

# Download test data (optional)
if [ "$1" == "--with-test-data" ]; then
    echo "Downloading test DICOM data..."
    ./scripts/download-test-data.sh
fi

echo "Setup complete! Run 'npm run tauri dev' to start development."
