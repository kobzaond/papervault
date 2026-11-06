import express from 'express';
import cors from 'cors';
import Database from 'better-sqlite3';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import fs from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3078;
const ADMIN_SECRET = process.env.ADMIN_SECRET || crypto.randomBytes(16).toString('hex');
const EXPIRY_DAYS = 30;

const db = new Database(join(__dirname, 'shares.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS shared_collections (
    token TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    label TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    last_synced_at TEXT,
    source_collection_id INTEGER
  );

  CREATE TABLE IF NOT EXISTS shared_papers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL,
    paper_id INTEGER,
    title TEXT NOT NULL,
    url TEXT,
    pdf_url TEXT,
    abstract TEXT,
    authors TEXT,
    service_name TEXT,
    bibtex TEXT,
    notes TEXT,
    starred INTEGER DEFAULT 0,
    flagged INTEGER DEFAULT 0,
    mininote TEXT,
    added_at TEXT NOT NULL,
    FOREIGN KEY (token) REFERENCES shared_collections(token) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_shared_papers_token ON shared_papers(token);
`);

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// Serve static frontend
app.use(express.static(join(__dirname, 'public')));

function generateToken() {
  return crypto.randomBytes(16).toString('hex');
}

function isExpired(expiresAt) {
  return new Date(expiresAt) < new Date();
}

function requireAdmin(req, res, next) {
  const auth = req.headers['x-admin-secret'];
  if (auth !== ADMIN_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// --- Admin endpoints (called by local PaperVault app) ---

// POST /api/share - Create or update a shared collection
app.post('/api/share', requireAdmin, (req, res) => {
  const { name, description, label, papers, sourceCollectionId, existingToken } = req.body;

  if (!name || !Array.isArray(papers)) {
    return res.status(400).json({ error: 'name and papers[] required' });
  }

  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();

  let token = existingToken;

  if (token) {
    const existing = db.prepare('SELECT token FROM shared_collections WHERE token = ?').get(token);
    if (existing) {
      db.prepare(`
        UPDATE shared_collections SET name = ?, description = ?, label = ?, last_synced_at = ?, expires_at = ?, source_collection_id = ?
        WHERE token = ?
      `).run(name, description || '', label || '', now, expiresAt, sourceCollectionId || null, token);

      db.prepare('DELETE FROM shared_papers WHERE token = ?').run(token);
    } else {
      token = null;
    }
  }

  if (!token) {
    token = generateToken();
    db.prepare(`
      INSERT INTO shared_collections (token, name, description, label, created_at, expires_at, last_synced_at, source_collection_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(token, name, description || '', label || '', now, expiresAt, now, sourceCollectionId || null);
  }

  const insertPaper = db.prepare(`
    INSERT INTO shared_papers (token, paper_id, title, url, pdf_url, abstract, authors, service_name, bibtex, notes, starred, flagged, mininote, added_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertMany = db.transaction((papers) => {
    for (const p of papers) {
      insertPaper.run(
        token, p.id || null, p.title || '', p.url || '', p.pdfUrl || '',
        p.abstract || '', p.authors || '', p.serviceName || '',
        p.bibtex || '', p.notes || '', p.starred ? 1 : 0,
        p.flagged ? 1 : 0, p.mininote || '', now
      );
    }
  });
  insertMany(papers);

  res.json({
    token,
    url: `http://${req.headers.host}/#/shared/${token}`,
    expiresAt,
  });
});

// POST /api/share/:token/sync - Re-sync papers for an existing share
app.post('/api/share/:token/sync', requireAdmin, (req, res) => {
  const { token } = req.params;
  const { papers, name, description } = req.body;

  const existing = db.prepare('SELECT token, expires_at FROM shared_collections WHERE token = ?').get(token);
  if (!existing) {
    return res.status(404).json({ error: 'Share not found' });
  }

  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    UPDATE shared_collections SET last_synced_at = ?, expires_at = ?, name = COALESCE(?, name), description = COALESCE(?, description)
    WHERE token = ?
  `).run(now, expiresAt, name || null, description || null, token);

  if (Array.isArray(papers)) {
    db.prepare('DELETE FROM shared_papers WHERE token = ?').run(token);

    const insertPaper = db.prepare(`
      INSERT INTO shared_papers (token, paper_id, title, url, pdf_url, abstract, authors, service_name, bibtex, notes, starred, flagged, mininote, added_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertMany = db.transaction((papers) => {
      for (const p of papers) {
        insertPaper.run(
          token, p.id || null, p.title || '', p.url || '', p.pdfUrl || '',
          p.abstract || '', p.authors || '', p.serviceName || '',
          p.bibtex || '', p.notes || '', p.starred ? 1 : 0,
          p.flagged ? 1 : 0, p.mininote || '', now
        );
      }
    });
    insertMany(papers);
  }

  res.json({ token, expiresAt });
});

// DELETE /api/share/:token - Revoke a share
app.delete('/api/share/:token', requireAdmin, (req, res) => {
  const { token } = req.params;
  db.prepare('DELETE FROM shared_papers WHERE token = ?').run(token);
  db.prepare('DELETE FROM shared_collections WHERE token = ?').run(token);
  res.json({ message: 'Deleted' });
});

// GET /api/admin/shares - List all shares
app.get('/api/admin/shares', requireAdmin, (req, res) => {
  const shares = db.prepare(`
    SELECT sc.*, COUNT(sp.id) as paper_count
    FROM shared_collections sc
    LEFT JOIN shared_papers sp ON sc.token = sp.token
    GROUP BY sc.token
    ORDER BY sc.created_at DESC
  `).all();

  res.json(shares.map(s => ({
    ...s,
    expired: isExpired(s.expires_at),
  })));
});

// --- Public endpoints (accessed by anyone with the token) ---

// GET /api/shared/:token - Get shared collection info + papers
app.get('/api/shared/:token', (req, res) => {
  const { token } = req.params;

  const col = db.prepare('SELECT * FROM shared_collections WHERE token = ?').get(token);
  if (!col) {
    return res.status(404).json({ error: 'Share not found or expired' });
  }
  if (isExpired(col.expires_at)) {
    return res.status(410).json({ error: 'This share link has expired' });
  }

  const papers = db.prepare('SELECT * FROM shared_papers WHERE token = ? ORDER BY added_at DESC').all(token);

  res.json({
    collection: {
      name: col.name,
      description: col.description,
      label: col.label,
      createdAt: col.created_at,
      expiresAt: col.expires_at,
      lastSyncedAt: col.last_synced_at,
    },
    papers: papers.map(p => ({
      id: p.id,
      title: p.title,
      url: p.url,
      pdfUrl: p.pdf_url,
      abstract: p.abstract,
      authors: p.authors,
      serviceName: p.service_name,
      bibtex: p.bibtex,
      notes: p.notes,
      starred: !!p.starred,
      flagged: !!p.flagged,
      mininote: p.mininote,
      addedAt: p.added_at,
    })),
  });
});

// GET /api/shared/:token/papers - Get papers with optional search/sort
app.get('/api/shared/:token/papers', (req, res) => {
  const { token } = req.params;
  const { search, sort } = req.query;

  const col = db.prepare('SELECT expires_at FROM shared_collections WHERE token = ?').get(token);
  if (!col) return res.status(404).json({ error: 'Share not found' });
  if (isExpired(col.expires_at)) return res.status(410).json({ error: 'Expired' });

  let query = 'SELECT * FROM shared_papers WHERE token = ?';
  const params = [token];

  if (search) {
    query += ' AND (title LIKE ? OR abstract LIKE ? OR authors LIKE ?)';
    const s = `%${search}%`;
    params.push(s, s, s);
  }

  switch (sort) {
    case 'title-asc': query += ' ORDER BY title ASC'; break;
    case 'title-desc': query += ' ORDER BY title DESC'; break;
    case 'date-asc': query += ' ORDER BY added_at ASC'; break;
    default: query += ' ORDER BY added_at DESC';
  }

  const papers = db.prepare(query).all(...params);
  res.json(papers.map(p => ({
    id: p.id,
    title: p.title,
    url: p.url,
    pdfUrl: p.pdf_url,
    abstract: p.abstract,
    authors: p.authors,
    serviceName: p.service_name,
    bibtex: p.bibtex,
    notes: p.notes,
    starred: !!p.starred,
    flagged: !!p.flagged,
    mininote: p.mininote,
    addedAt: p.added_at,
  })));
});

// Cleanup expired shares (runs on startup and every 6 hours)
function cleanupExpired() {
  const now = new Date().toISOString();
  const expired = db.prepare('SELECT token FROM shared_collections WHERE expires_at < ?').all(now);
  for (const { token } of expired) {
    db.prepare('DELETE FROM shared_papers WHERE token = ?').run(token);
    db.prepare('DELETE FROM shared_collections WHERE token = ?').run(token);
  }
  if (expired.length > 0) {
    console.log(`Cleaned up ${expired.length} expired share(s)`);
  }
}
cleanupExpired();
setInterval(cleanupExpired, 6 * 60 * 60 * 1000);

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Share server running on port ${PORT}`);
  console.log(`Admin secret: ${ADMIN_SECRET}`);
});
