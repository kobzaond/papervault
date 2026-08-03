#!/bin/bash
# Build a standalone binary for the Research Papers backend server.
# Produces: backend/research-papers-server (Linux) or research-papers-server.exe (Windows)
#
# Prerequisites:
#   - SBCL installed
#   - Quicklisp installed and configured

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUTPUT="${1:-$SCRIPT_DIR/research-papers-server}"

echo "Building standalone backend binary..."

sbcl --noinform --non-interactive \
     --eval '(require :asdf)' \
     --eval "(push #p\"$SCRIPT_DIR/\" asdf:*central-registry*)" \
     --eval '(ql:quickload "research-papers" :silent t)' \
     --eval "(sb-ext:save-lisp-and-die \"$OUTPUT\" :toplevel #'research-papers:main :executable t :compression t)"

if [ $? -eq 0 ]; then
    chmod +x "$OUTPUT"
    echo "Built: $OUTPUT"
    echo "Size: $(du -h "$OUTPUT" | cut -f1)"
else
    echo "Build failed!"
    exit 1
fi
