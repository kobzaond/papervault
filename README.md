# PaperVault

A desktop application for managing, organizing, and searching research papers. Add papers by URL, get automatic metadata extraction and AI-generated summaries, organize into collections, and find papers using semantic or keyword search.

![PaperVault Screenshot](screenshot.png)

## Features

- **Add papers by URL** - automatic metadata extraction (title, abstract, authors, favicon)
- **AI summaries** - GPT-powered paper summaries generated in the background
- **Collections** - organize papers into folders, drag & drop between collections
- **Semantic search** - find papers by meaning using BAAI/bge-small-en-v1.5 embeddings
- **Keyword search** - full-text search across titles, abstracts, and notes
- **Card & table views** - visual card grid with row expansion, or compact table
- **Star & flag papers** - mark important papers for quick reference
- **Mini notes** - short annotations displayed directly on paper cards
- **Collection notes** - markdown documents per collection with live preview
- **Dark mode** - automatic system theme detection
- **Cross-platform** - Linux (.deb) and Windows (.msi/.exe) via Tauri

## Architecture

| Layer | Technology |
|-------|-----------|
| Desktop shell | Tauri 2 (Rust) |
| Frontend | React 18 + TypeScript + Tailwind CSS + Framer Motion |
| Backend API | Common Lisp (SBCL) + Hunchentoot |
| Database | SQLite |
| Embeddings | Python + Flask + sentence-transformers |
| AI | OpenAI API (configurable model) |

## Download

**Linux (Snap Store):**

```bash
sudo snap install papervault
```

The snap keeps its data in `~/snap/papervault/`, separate from a `.deb` or source install.

**Linux (amd64, .deb):** [PaperVault_1.0.0_amd64.deb](https://kobzaond.cloud/PaperVault_1.0.0_amd64.deb)

```bash
wget https://kobzaond.cloud/PaperVault_1.0.0_amd64.deb
sudo dpkg -i PaperVault_1.0.0_amd64.deb
```

## Quick Start (from source)

### Prerequisites

- SBCL + Quicklisp
- Node.js 18+
- Rust toolchain
- Python 3.9+

Or run the setup script:

```bash
./setup.sh
```

### Development

```bash
./run.sh          # Backend + embeddings + Vite dev server
./run.sh --tauri  # Same but with Tauri desktop window
```

Open http://localhost:5173 (browser mode) or wait for the Tauri window.

### Build

```bash
./build.sh        # Produces .deb (Linux) or .msi (Windows via build.bat)
snapcraft pack    # Wraps the .deb from ./build.sh into a snap (needs snapcraft + LXD)
```

Build the embeddings service in a fresh virtualenv so the CPU-only torch is used.

## Configuration

All settings (including OpenAI API key) are configured via the in-app Settings dialog. Config is stored at `~/.config/research-papers/config.lisp`.

## How It Works

1. Paste a paper URL and click Add
2. The backend scrapes metadata (title, abstract, favicon) from the page
3. If scraping fails (e.g. Cloudflare-protected sites), GPT extracts metadata from its knowledge
4. An AI summary is generated asynchronously in the background
5. Papers are stored in SQLite; embeddings are computed for semantic search
6. Organize papers into collections, add markdown notes, star/flag for priority

## License

MIT
