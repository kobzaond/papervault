#!/bin/bash
# Build the complete PaperVault application as a distributable package.
#
# This script:
#   1. Builds the CL backend into a standalone binary
#   2. Builds the Python embeddings service into a standalone binary
#   3. Copies both into the Tauri sidecar directory with the correct target triple
#   4. Runs `tauri build` to produce the final installer
#
# Prerequisites:
#   - SBCL + Quicklisp
#   - Python 3.9+ with pip (for PyInstaller, sentence-transformers, etc.)
#   - Rust toolchain (cargo, rustc)
#   - Node.js + npm
#   - Tauri CLI: npm install -g @tauri-apps/cli
#
# Usage:
#   ./build.sh           # Build for current platform
#   ./build.sh --debug   # Debug build (faster, no optimization)

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/backend"
EMBEDDINGS_DIR="$SCRIPT_DIR/embeddings"
FRONTEND_DIR="$SCRIPT_DIR/frontend"
BINARIES_DIR="$FRONTEND_DIR/src-tauri/binaries"

DEBUG_MODE=false
if [ "$1" = "--debug" ]; then
    DEBUG_MODE=true
fi

# Detect target triple
detect_target_triple() {
    if command -v rustc &>/dev/null; then
        rustc -vV | grep host | cut -d' ' -f2
    else
        # Fallback detection
        local arch=$(uname -m)
        local os=$(uname -s | tr '[:upper:]' '[:lower:]')
        case "$arch" in
            x86_64) arch="x86_64" ;;
            aarch64|arm64) arch="aarch64" ;;
        esac
        case "$os" in
            linux) echo "${arch}-unknown-linux-gnu" ;;
            darwin) echo "${arch}-apple-darwin" ;;
            mingw*|msys*|cygwin*) echo "${arch}-pc-windows-msvc" ;;
        esac
    fi
}

TARGET_TRIPLE=$(detect_target_triple)
echo "=== Building PaperVault ==="
echo "Target: $TARGET_TRIPLE"
echo ""

# --- Step 1: Build backend ---
echo "--- [1/4] Building CL backend ---"
BACKEND_BIN="$BINARIES_DIR/research-papers-server-$TARGET_TRIPLE"
if [[ "$TARGET_TRIPLE" == *"windows"* ]]; then
    BACKEND_BIN="${BACKEND_BIN}.exe"
fi

bash "$BACKEND_DIR/build.sh" "$BACKEND_BIN"
echo ""

# --- Step 2: Build embeddings service ---
echo "--- [2/4] Building embeddings service ---"
EMBEDDINGS_BIN_NAME="research-papers-embeddings"
if [[ "$TARGET_TRIPLE" == *"windows"* ]]; then
    EMBEDDINGS_BIN_NAME="${EMBEDDINGS_BIN_NAME}.exe"
fi

# PyInstaller builds to dist/
(cd "$EMBEDDINGS_DIR" && bash build.sh "$EMBEDDINGS_DIR/dist")

# Copy with target-triple suffix
EMBEDDINGS_BIN="$BINARIES_DIR/research-papers-embeddings-$TARGET_TRIPLE"
if [[ "$TARGET_TRIPLE" == *"windows"* ]]; then
    EMBEDDINGS_BIN="${EMBEDDINGS_BIN}.exe"
fi
cp "$EMBEDDINGS_DIR/dist/$EMBEDDINGS_BIN_NAME" "$EMBEDDINGS_BIN"
chmod +x "$EMBEDDINGS_BIN"
echo ""

# --- Step 3: Install frontend dependencies ---
echo "--- [3/4] Installing frontend dependencies ---"
(cd "$FRONTEND_DIR" && npm install)
echo ""

# --- Step 4: Build Tauri app ---
echo "--- [4/4] Building Tauri application ---"
if [ "$DEBUG_MODE" = true ]; then
    (cd "$FRONTEND_DIR" && npx tauri build --debug)
else
    (cd "$FRONTEND_DIR" && npx tauri build)
fi

echo ""
echo "=== Build complete! ==="
echo "Output at: $FRONTEND_DIR/src-tauri/target/release/bundle/"
echo ""
echo "Artifacts:"
ls "$FRONTEND_DIR/src-tauri/target/release/bundle/"*/* 2>/dev/null || \
ls "$FRONTEND_DIR/src-tauri/target/debug/bundle/"*/* 2>/dev/null || \
echo "(check src-tauri/target/*/bundle/)"
