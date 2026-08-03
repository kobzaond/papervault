#!/bin/bash
# Start the Research Papers API server using SBCL
#
# Prerequisites:
#   - SBCL installed
#   - Quicklisp installed and configured
#
# Usage: ./start.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

exec sbcl --noinform --non-interactive \
     --eval '(require :asdf)' \
     --eval "(push #p\"$SCRIPT_DIR/\" asdf:*central-registry*)" \
     --eval '(ql:quickload "research-papers" :silent t)' \
     --eval '(research-papers:main)'
