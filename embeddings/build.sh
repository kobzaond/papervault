#!/bin/bash
# Build a standalone binary for the embeddings service using PyInstaller.
# Produces: embeddings/dist/research-papers-embeddings
#
# Prerequisites:
#   - Python 3.9+ with pip
#   - PyInstaller: pip install pyinstaller

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUTPUT_DIR="${1:-$SCRIPT_DIR/dist}"

echo "Building standalone embeddings binary..."

# Install dependencies if needed. Torch comes from the CPU-only index first;
# the default PyPI build bundles CUDA and makes the binary ~2.8 GB.
# Use a fresh virtualenv: an already-installed CUDA torch is kept as is.
pip install --quiet torch --index-url https://download.pytorch.org/whl/cpu
pip install --quiet pyinstaller flask sentence-transformers numpy

# Build with PyInstaller
pyinstaller \
    --noconfirm \
    --onefile \
    --name research-papers-embeddings \
    --distpath "$OUTPUT_DIR" \
    --hidden-import=sentence_transformers \
    --hidden-import=torch \
    --hidden-import=numpy \
    --hidden-import=flask \
    --collect-all sentence_transformers \
    --collect-all torch \
    "$SCRIPT_DIR/server.py"

if [ $? -eq 0 ]; then
    echo "Built: $OUTPUT_DIR/research-papers-embeddings"
    echo "Size: $(du -h "$OUTPUT_DIR/research-papers-embeddings" | cut -f1)"
else
    echo "Build failed!"
    exit 1
fi
