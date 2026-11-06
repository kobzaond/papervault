import { Paper, Collection, CollectionNote, Settings, Workspace, PaperMacro, ShareToken } from './types';

const BASE_URL = 'http://localhost:8089';
const EMBED_URL = 'http://localhost:8090';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`API error ${response.status}: ${errorText}`);
  }
  return response.json();
}

// In the desktop app the backend sidecar starts together with the window and
// may not be listening yet, while the app fetches its initial data only once.
export async function waitForBackend(timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetch(`${BASE_URL}/api/services`);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

export async function fetchPapers(params: {
  search?: string;
  service?: string;
  sort?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<Paper[]> {
  const searchParams = new URLSearchParams();
  if (params.search) searchParams.set('search', params.search);
  if (params.service) searchParams.set('service', params.service);
  if (params.sort) searchParams.set('sort', params.sort);
  if (params.dateFrom) searchParams.set('date_from', params.dateFrom);
  if (params.dateTo) searchParams.set('date_to', params.dateTo);
  const query = searchParams.toString();
  return request<Paper[]>(`/api/papers${query ? `?${query}` : ''}`);
}

export async function fetchUnsortedPapers(params: {
  search?: string;
  sort?: string;
}): Promise<Paper[]> {
  const searchParams = new URLSearchParams();
  if (params.search) searchParams.set('search', params.search);
  if (params.sort) searchParams.set('sort', params.sort);
  const query = searchParams.toString();
  return request<Paper[]>(`/api/papers/unsorted${query ? `?${query}` : ''}`);
}

export async function fetchPaper(id: number): Promise<Paper> {
  return request<Paper>(`/api/papers/${id}`);
}

export async function addPaper(url: string, useGpt: boolean, workspaceId?: number | null): Promise<Paper> {
  return request<Paper>('/api/papers', {
    method: 'POST',
    body: JSON.stringify({ url, useGpt, workspaceId: workspaceId || undefined }),
  });
}

export async function updatePaper(
  id: number,
  data: { url?: string; title?: string; serviceName?: string; abstract?: string; notes?: string; starred?: boolean; flagged?: boolean; mininote?: string | null }
): Promise<Paper> {
  return request<Paper>(`/api/papers/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deletePaper(id: number): Promise<void> {
  await fetch(`${BASE_URL}/api/papers/${id}`, { method: 'DELETE' });
}

export async function regenerateSummary(id: number): Promise<Paper> {
  return request<Paper>(`/api/papers/${id}/regenerate-summary`, {
    method: 'POST',
  });
}

export async function fetchBibtex(id: number): Promise<{ bibtex: string; source: string }> {
  return request<{ bibtex: string; source: string }>(`/api/papers/${id}/bibtex`);
}

export async function fetchServices(): Promise<string[]> {
  return request<string[]>('/api/services');
}

export async function fetchSettings(): Promise<Settings> {
  return request<Settings>('/api/settings');
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  return request<Settings>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

// Collections API
export async function fetchCollections(): Promise<Collection[]> {
  return request<Collection[]>('/api/collections');
}

export async function createCollection(name: string, description: string, parentId?: number | null, workspaceId?: number | null): Promise<Collection> {
  return request<Collection>('/api/collections', {
    method: 'POST',
    body: JSON.stringify({ name, description, parentId: parentId || null, workspaceId: workspaceId || undefined }),
  });
}

export async function updateCollection(id: number, name: string, description: string): Promise<Collection> {
  return request<Collection>(`/api/collections/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ name, description }),
  });
}

export async function deleteCollection(id: number): Promise<void> {
  await fetch(`${BASE_URL}/api/collections/${id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function fetchCollectionPapers(
  id: number,
  params: { search?: string; sort?: string }
): Promise<Paper[]> {
  const searchParams = new URLSearchParams();
  if (params.search) searchParams.set('search', params.search);
  if (params.sort) searchParams.set('sort', params.sort);
  const query = searchParams.toString();
  return request<Paper[]>(`/api/collections/${id}/papers${query ? `?${query}` : ''}`);
}

export async function addPaperToCollection(collectionId: number, paperId: number): Promise<void> {
  await request<void>(`/api/collections/${collectionId}/papers`, {
    method: 'POST',
    body: JSON.stringify({ paperId }),
  });
}

export async function removePaperFromCollection(collectionId: number, paperId: number): Promise<void> {
  await fetch(`${BASE_URL}/api/collections/${collectionId}/papers/${paperId}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  });
}

// Collection Notes API
export async function fetchCollectionNotes(collectionId: number): Promise<CollectionNote[]> {
  return request<CollectionNote[]>(`/api/collections/${collectionId}/notes`);
}

export async function createNote(collectionId: number, title: string, content: string): Promise<CollectionNote> {
  return request<CollectionNote>(`/api/collections/${collectionId}/notes`, {
    method: 'POST',
    body: JSON.stringify({ title, content }),
  });
}

export async function updateNote(id: number, title: string, content: string): Promise<CollectionNote> {
  return request<CollectionNote>(`/api/notes/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ title, content }),
  });
}

export async function deleteNote(id: number): Promise<void> {
  await fetch(`${BASE_URL}/api/notes/${id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  });
}

// Workspace API
export async function fetchWorkspaces(): Promise<Workspace[]> {
  return request<Workspace[]>('/api/workspaces');
}

export async function createWorkspace(name: string, description: string): Promise<Workspace> {
  return request<Workspace>('/api/workspaces', {
    method: 'POST',
    body: JSON.stringify({ name, description }),
  });
}

export async function updateWorkspace(id: number, name: string, description: string): Promise<Workspace> {
  return request<Workspace>(`/api/workspaces/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ name, description }),
  });
}

export async function setDefaultWorkspace(id: number): Promise<Workspace> {
  return request<Workspace>(`/api/workspaces/${id}/default`, {
    method: 'PUT',
  });
}

export async function deleteWorkspace(id: number): Promise<void> {
  await fetch(`${BASE_URL}/api/workspaces/${id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function fetchWorkspacePapers(workspaceId: number, params: {
  search?: string;
  service?: string;
  sort?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<Paper[]> {
  const searchParams = new URLSearchParams();
  if (params.search) searchParams.set('search', params.search);
  if (params.service) searchParams.set('service', params.service);
  if (params.sort) searchParams.set('sort', params.sort);
  if (params.dateFrom) searchParams.set('date_from', params.dateFrom);
  if (params.dateTo) searchParams.set('date_to', params.dateTo);
  const query = searchParams.toString();
  return request<Paper[]>(`/api/workspaces/${workspaceId}/papers${query ? `?${query}` : ''}`);
}

export async function fetchWorkspaceUnsortedPapers(workspaceId: number, params: {
  search?: string;
  sort?: string;
}): Promise<Paper[]> {
  const searchParams = new URLSearchParams();
  if (params.search) searchParams.set('search', params.search);
  if (params.sort) searchParams.set('sort', params.sort);
  const query = searchParams.toString();
  return request<Paper[]>(`/api/workspaces/${workspaceId}/papers/unsorted${query ? `?${query}` : ''}`);
}

export async function fetchWorkspaceCollections(workspaceId: number): Promise<Collection[]> {
  return request<Collection[]>(`/api/workspaces/${workspaceId}/collections`);
}

// Macros API
export async function fetchMacros(): Promise<PaperMacro[]> {
  return request<PaperMacro[]>('/api/macros');
}

export async function createMacro(name: string, description: string, code: string): Promise<PaperMacro> {
  return request<PaperMacro>('/api/macros', {
    method: 'POST',
    body: JSON.stringify({ name, description, code }),
  });
}

export async function updateMacro(id: number, name: string, description: string, code: string): Promise<PaperMacro> {
  return request<PaperMacro>(`/api/macros/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ name, description, code }),
  });
}

export async function deleteMacro(id: number): Promise<void> {
  await fetch(`${BASE_URL}/api/macros/${id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function runMacro(code: string): Promise<{ success: boolean; result?: string; error?: string; type?: string; paperIds?: number[] }> {
  return request<{ success: boolean; result?: string; error?: string; type?: string; paperIds?: number[] }>('/api/macros/run', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

// PDF Annotations API
export interface PdfAnnotation {
  id: number;
  paperId: number;
  page: number;
  content: string;
  highlightText: string;
  positionX: number;
  positionY: number;
  color: string;
  createdAt: string;
}

export async function fetchAnnotations(paperId: number): Promise<PdfAnnotation[]> {
  return request<PdfAnnotation[]>(`/api/papers/${paperId}/annotations`);
}

export async function createAnnotation(paperId: number, data: {
  page: number;
  content: string;
  highlightText?: string;
  positionX?: number;
  positionY?: number;
  color?: string;
}): Promise<PdfAnnotation> {
  return request<PdfAnnotation>(`/api/papers/${paperId}/annotations`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateAnnotation(id: number, data: {
  content?: string;
  color?: string;
}): Promise<PdfAnnotation> {
  return request<PdfAnnotation>(`/api/annotations/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteAnnotation(id: number): Promise<void> {
  await fetch(`${BASE_URL}/api/annotations/${id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  });
}

// Semantic Search (embeddings service on port 8090)
export async function semanticSearch(query: string, limit = 20): Promise<{ id: number; score: number }[]> {
  const resp = await fetch(`${EMBED_URL}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, limit }),
  });
  if (!resp.ok) {
    throw new Error('Semantic search service unavailable');
  }
  const data = await resp.json();
  return data.results;
}

// Share tokens
export async function fetchCollectionShares(collectionId: number): Promise<ShareToken[]> {
  return request<ShareToken[]>(`/api/collections/${collectionId}/shares`);
}

export async function createCollectionShare(collectionId: number, label?: string): Promise<ShareToken> {
  return request<ShareToken>(`/api/collections/${collectionId}/shares`, {
    method: 'POST',
    body: JSON.stringify({ label: label || '' }),
  });
}

export async function deleteShare(shareId: number): Promise<void> {
  await fetch(`${BASE_URL}/api/shares/${shareId}`, { method: 'DELETE' });
}

export async function updateShareRemote(shareId: number, remoteUrl: string, expiresAt: string): Promise<void> {
  await request<void>(`/api/shares/${shareId}/remote`, {
    method: 'PUT',
    body: JSON.stringify({ remoteUrl, expiresAt }),
  });
}

// Shared collection access (token-based)
export async function fetchSharedCollection(token: string): Promise<{ collection: Collection; papers: Paper[] }> {
  return request<{ collection: Collection; papers: Paper[] }>(`/api/shared/${token}`);
}

export async function fetchSharedPapers(token: string, params: { search?: string; sort?: string }): Promise<Paper[]> {
  const searchParams = new URLSearchParams();
  if (params.search) searchParams.set('search', params.search);
  if (params.sort) searchParams.set('sort', params.sort);
  const query = searchParams.toString();
  return request<Paper[]>(`/api/shared/${token}/papers${query ? `?${query}` : ''}`);
}

export async function addSharedPaper(token: string, url: string): Promise<Paper> {
  return request<Paper>(`/api/shared/${token}/papers`, {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

export async function deleteSharedPaper(token: string, paperId: number): Promise<void> {
  await fetch(`${BASE_URL}/api/shared/${token}/papers/${paperId}`, { method: 'DELETE' });
}
