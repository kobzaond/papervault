#!/bin/bash
# Setup script for PaperVault
# Installs: Node.js (via nvm), Rust (via rustup), Tauri deps, SBCL + Quicklisp
set -e

echo "============================================"
echo "  PaperVault - Setup"
echo "============================================"
echo ""

# --- System dependencies for Tauri (Linux) ---
if [[ "$OSTYPE" == "linux-gnu"* ]]; then
    echo "[*] Installing Tauri system dependencies..."
    sudo apt-get update
    sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential curl wget \
        file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
fi

# --- Node.js via nvm ---
if command -v node &>/dev/null; then
    echo "[OK] Node.js already installed: $(node --version)"
else
    echo "[*] Installing Node.js via nvm..."
    curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash

    export NVM_DIR="$HOME/.nvm"
    [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"

    nvm install --lts
    nvm use --lts
    echo "[OK] Node.js installed: $(node --version)"
fi

# --- Rust via rustup ---
if command -v rustc &>/dev/null; then
    echo "[OK] Rust already installed: $(rustc --version)"
else
    echo "[*] Installing Rust via rustup..."
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
    source "$HOME/.cargo/env"
    echo "[OK] Rust installed: $(rustc --version)"
fi

# --- SBCL ---
if command -v sbcl &>/dev/null; then
    echo "[OK] SBCL already installed: $(sbcl --version)"
else
    echo "[*] Installing SBCL..."
    sudo apt-get install -y sbcl
    echo "[OK] SBCL installed: $(sbcl --version)"
fi

# --- Quicklisp ---
QUICKLISP_DIR="$HOME/quicklisp"
if [ -f "$QUICKLISP_DIR/setup.lisp" ]; then
    echo "[OK] Quicklisp already installed"
else
    echo "[*] Installing Quicklisp..."
    curl -o /tmp/quicklisp.lisp https://beta.quicklisp.org/quicklisp.lisp
    sbcl --non-interactive \
         --load /tmp/quicklisp.lisp \
         --eval '(quicklisp-quickstart:install)' \
         --eval '(ql:add-to-init-file)'
    rm /tmp/quicklisp.lisp
    echo "[OK] Quicklisp installed"
fi

# --- Frontend dependencies ---
echo ""
echo "[*] Installing frontend dependencies..."
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"

cd "$(dirname "$0")/frontend"
npm install
echo "[OK] Frontend dependencies installed"

# --- Backend CL dependencies (preload) ---
echo ""
echo "[*] Preloading Common Lisp libraries..."
cd "$(dirname "$0")/backend"
sbcl --non-interactive \
     --eval '(ql:quickload (list "hunchentoot" "cl-json" "dexador" "plump" "sqlite" "cl-ppcre" "local-time" "alexandria" "str"))' \
     --eval '(format t "~%[OK] CL libraries loaded~%")'

echo ""
echo "============================================"
echo "  Setup complete!"
echo ""
echo "  To run:"
echo "    1. Start backend:  cd backend && ./start.sh"
echo "    2. Start frontend: cd frontend && npm run tauri:dev"
echo ""
echo "  Or browser-only (no Tauri):"
echo "    cd frontend && npm run dev"
echo "    Open http://localhost:5173"
echo ""
echo "  To build a distributable app:"
echo "    cd frontend && npm run tauri:build"
echo "============================================"
