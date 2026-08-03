#!/bin/bash
# Single script to launch PaperVault (backend + embeddings + frontend)
# Usage:
#   ./run.sh          - starts all services + Vite (open http://localhost:5173)
#   ./run.sh --tauri  - starts all services + Tauri desktop window
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
USE_TAURI=false
[[ "${1:-}" == "--tauri" ]] && USE_TAURI=true

# Increase file descriptor limit
ulimit -n 65536 2>/dev/null || ulimit -n 8192 2>/dev/null || true

# Load nvm if available
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"

# Source cargo env if available
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"

cleanup() {
    echo ""
    echo "Shutting down..."
    [ -n "$BACKEND_PID" ] && kill "$BACKEND_PID" 2>/dev/null
    [ -n "$EMBED_PID" ] && kill "$EMBED_PID" 2>/dev/null
    [ -n "$FRONTEND_PID" ] && kill "$FRONTEND_PID" 2>/dev/null
    wait 2>/dev/null
    echo "Done."
}
trap cleanup EXIT INT TERM

echo "=== Starting PaperVault ==="
echo ""

# Kill any leftover processes on our ports
lsof -ti:8089 | xargs kill 2>/dev/null || true
lsof -ti:8090 | xargs kill 2>/dev/null || true
lsof -ti:5173 | xargs kill 2>/dev/null || true
sleep 1

# Start CL backend
echo "[*] Starting Common Lisp backend on port 8089..."
cd "$SCRIPT_DIR/backend"
sbcl --noinform --non-interactive \
     --eval '(require :asdf)' \
     --eval "(push #p\"$SCRIPT_DIR/backend/\" asdf:*central-registry*)" \
     --eval '(ql:quickload "research-papers" :silent t)' \
     --eval '(research-papers:main)' &
BACKEND_PID=$!

# Wait for backend to be ready
echo "[*] Waiting for backend..."
for i in $(seq 1 30); do
    if curl -s http://localhost:8089/api/papers >/dev/null 2>&1; then
        echo "[OK] Backend is ready."
        break
    fi
    sleep 1
done

# Start embeddings service (optional - semantic search won't work without it)
echo "[*] Starting embeddings service on port 8090..."
cd "$SCRIPT_DIR/embeddings"
python3 server.py &
EMBED_PID=$!

# Don't wait for embeddings - model download can take a while on first run
# The frontend will gracefully fall back to keyword search if it's not ready
echo "[*] Embeddings service starting (model may download on first run)..."

# Start frontend
cd "$SCRIPT_DIR/frontend"

if [ "$USE_TAURI" = true ] && command -v cargo &>/dev/null; then
    echo "[*] Building and launching Tauri app..."
    npx tauri dev &
    FRONTEND_PID=$!
    echo ""
    echo "=== Tauri app launching... ==="
else
    echo "[*] Starting Vite dev server..."
    npx vite --port 5173 --open &
    FRONTEND_PID=$!
    sleep 2
    echo ""
    echo "=== Running! ==="
    echo "  Backend:     http://localhost:8089"
    echo "  Embeddings:  http://localhost:8090"
    echo "  Frontend:    http://localhost:5173"
fi

echo ""
echo "  Press Ctrl+C to stop."
echo ""

wait
