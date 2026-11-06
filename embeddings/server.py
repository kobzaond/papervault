"""
Lightweight embedding service for the Research Papers Manager app.
Uses BAAI/bge-small-en-v1.5 via sentence-transformers, stores embeddings in SQLite,
and exposes a simple HTTP API on port 8090.
"""

import os
import sqlite3
import threading

import numpy as np
from flask import Flask, jsonify, request
from sentence_transformers import SentenceTransformer

app = Flask(__name__)

MODEL_NAME = "BAAI/bge-small-en-v1.5"
DB_DIR = os.path.expanduser("~/.config/research-papers")
DB_PATH = os.path.join(DB_DIR, "embeddings.db")
PORT = 8090

# Same policy as the backend (see *allowed-origins* in api.lisp)
ALLOWED_ORIGINS = {
    "tauri://localhost",       # Tauri on Linux and macOS
    "http://tauri.localhost",  # Tauri on Windows
    "https://tauri.localhost",
    "http://localhost:5173",   # Vite dev server
}
ALLOWED_HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}

DOC_PREFIX = "Represent this sentence: "
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "

# Global state
model = None
model_lock = threading.Lock()
embeddings_cache = {}  # id -> numpy array
cache_lock = threading.Lock()


def get_model():
    """Lazy-load the sentence-transformer model."""
    global model
    if model is None:
        with model_lock:
            if model is None:
                print(f"Loading model {MODEL_NAME}...")
                model = SentenceTransformer(MODEL_NAME)
                print("Model loaded.")
    return model


def init_db():
    """Initialize the SQLite database and table."""
    os.makedirs(DB_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS embeddings (
            id INTEGER PRIMARY KEY,
            embedding BLOB NOT NULL
        )
    """)
    conn.commit()
    conn.close()


def load_cache():
    """Load all embeddings from SQLite into memory."""
    global embeddings_cache
    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute("SELECT id, embedding FROM embeddings").fetchall()
    conn.close()
    with cache_lock:
        embeddings_cache = {}
        for row in rows:
            paper_id = row[0]
            emb = np.frombuffer(row[1], dtype=np.float32)
            embeddings_cache[paper_id] = emb
    print(f"Loaded {len(embeddings_cache)} embeddings into cache.")


def cosine_similarity(a, b_matrix):
    """Compute cosine similarity between vector a and each row in b_matrix."""
    # a: (dim,), b_matrix: (n, dim)
    a_norm = a / (np.linalg.norm(a) + 1e-10)
    b_norms = b_matrix / (np.linalg.norm(b_matrix, axis=1, keepdims=True) + 1e-10)
    return np.dot(b_norms, a_norm)


@app.before_request
def check_origin():
    """Reject other web pages and DNS rebinding; non-browser clients send no Origin."""
    origin = request.headers.get("Origin")
    if request.host not in ALLOWED_HOSTS or (origin is not None and origin not in ALLOWED_ORIGINS):
        return jsonify({"error": "Forbidden"}), 403


@app.after_request
def add_cors_headers(response):
    origin = request.headers.get("Origin")
    if origin in ALLOWED_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    return response


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "model": MODEL_NAME})


@app.route("/embed", methods=["POST"])
def embed():
    data = request.get_json()
    if not data or "id" not in data or "text" not in data:
        return jsonify({"error": "Request must include 'id' and 'text' fields"}), 400

    paper_id = int(data["id"])
    text = data["text"]

    # Prepend the document prefix for bge models
    prefixed_text = DOC_PREFIX + text

    # Generate embedding
    m = get_model()
    embedding = m.encode([prefixed_text], normalize_embeddings=True)[0]
    embedding = embedding.astype(np.float32)

    # Store in SQLite
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        "INSERT OR REPLACE INTO embeddings (id, embedding) VALUES (?, ?)",
        (paper_id, embedding.tobytes()),
    )
    conn.commit()
    conn.close()

    # Update in-memory cache
    with cache_lock:
        embeddings_cache[paper_id] = embedding

    return jsonify({"id": paper_id, "status": "ok"})


@app.route("/embed/<int:paper_id>", methods=["DELETE"])
def delete_embed(paper_id):
    # Remove from SQLite
    conn = sqlite3.connect(DB_PATH)
    conn.execute("DELETE FROM embeddings WHERE id = ?", (paper_id,))
    conn.commit()
    conn.close()

    # Remove from in-memory cache
    with cache_lock:
        embeddings_cache.pop(paper_id, None)

    return jsonify({"status": "ok"})


@app.route("/search", methods=["POST"])
def search():
    data = request.get_json()
    if not data or "query" not in data:
        return jsonify({"error": "Request must include 'query' field"}), 400

    query = data["query"]
    limit = int(data.get("limit", 20))

    with cache_lock:
        if not embeddings_cache:
            return jsonify({"results": []})
        ids = list(embeddings_cache.keys())
        matrix = np.array([embeddings_cache[i] for i in ids], dtype=np.float32)

    # Prepend the query prefix for bge models
    prefixed_query = QUERY_PREFIX + query

    # Generate query embedding
    m = get_model()
    query_embedding = m.encode([prefixed_query], normalize_embeddings=True)[0]
    query_embedding = query_embedding.astype(np.float32)

    # Compute cosine similarities
    scores = cosine_similarity(query_embedding, matrix)

    # Sort by score descending and apply limit
    scored = list(zip(ids, scores.tolist()))
    scored.sort(key=lambda x: x[1], reverse=True)
    scored = scored[:limit]

    results = [{"id": paper_id, "score": round(score, 6)} for paper_id, score in scored]
    return jsonify({"results": results})


if __name__ == "__main__":
    init_db()
    load_cache()

    # Pre-load the model so it's ready when the server starts
    get_model()

    print(f"Embedding service ready on port {PORT}")
    app.run(host="127.0.0.1", port=PORT)
