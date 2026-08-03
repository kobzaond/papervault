@echo off
REM Build the complete PaperVault application for Windows.
REM
REM Prerequisites:
REM   - SBCL + Quicklisp (https://www.sbcl.org/platform-table.html)
REM   - Python 3.9+ with pip
REM   - Rust toolchain (rustup)
REM   - Node.js + npm
REM   - Tauri CLI: npm install -g @tauri-apps/cli
REM
REM Usage: build.bat

setlocal enabledelayedexpansion

set SCRIPT_DIR=%~dp0
set BACKEND_DIR=%SCRIPT_DIR%backend
set EMBEDDINGS_DIR=%SCRIPT_DIR%embeddings
set FRONTEND_DIR=%SCRIPT_DIR%frontend
set BINARIES_DIR=%FRONTEND_DIR%\src-tauri\binaries

REM Detect target triple
for /f "tokens=2 delims= " %%a in ('rustc -vV ^| findstr host') do set TARGET_TRIPLE=%%a

echo === Building PaperVault ===
echo Target: %TARGET_TRIPLE%
echo.

REM --- Step 1: Build backend ---
echo --- [1/4] Building CL backend ---
set BACKEND_BIN=%BINARIES_DIR%\research-papers-server-%TARGET_TRIPLE%.exe

sbcl --noinform --non-interactive ^
     --eval "(require :asdf)" ^
     --eval "(push #p\"%BACKEND_DIR:\=/%/\" asdf:*central-registry*)" ^
     --eval "(ql:quickload \"research-papers\" :silent t)" ^
     --eval "(sb-ext:save-lisp-and-die \"%BACKEND_BIN:\=/%\" :toplevel #'research-papers:main :executable t :compression t)"

if errorlevel 1 (
    echo Backend build failed!
    exit /b 1
)
echo.

REM --- Step 2: Build embeddings service ---
echo --- [2/4] Building embeddings service ---
pip install --quiet pyinstaller flask sentence-transformers numpy

pyinstaller --noconfirm --onefile ^
    --name research-papers-embeddings ^
    --distpath "%EMBEDDINGS_DIR%\dist" ^
    --hidden-import=sentence_transformers ^
    --hidden-import=torch ^
    --hidden-import=numpy ^
    --hidden-import=flask ^
    --collect-all sentence_transformers ^
    --collect-all torch ^
    "%EMBEDDINGS_DIR%\server.py"

if errorlevel 1 (
    echo Embeddings build failed!
    exit /b 1
)

copy "%EMBEDDINGS_DIR%\dist\research-papers-embeddings.exe" "%BINARIES_DIR%\research-papers-embeddings-%TARGET_TRIPLE%.exe"
echo.

REM --- Step 3: Install frontend dependencies ---
echo --- [3/4] Installing frontend dependencies ---
cd /d "%FRONTEND_DIR%"
call npm install
echo.

REM --- Step 4: Build Tauri app ---
echo --- [4/4] Building Tauri application ---
npx tauri build

if errorlevel 1 (
    echo Tauri build failed!
    exit /b 1
)

echo.
echo === Build complete! ===
echo Output at: %FRONTEND_DIR%\src-tauri\target\release\bundle\
dir /b "%FRONTEND_DIR%\src-tauri\target\release\bundle\*"

endlocal
