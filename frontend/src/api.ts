import { Paper, Collection, CollectionNote, Settings } from './types';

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

export async function addPaper(url: string, useGpt: boolean): Promise<Paper> {
  return request<Paper>('/api/papers', {
    method: 'POST',
    body: JSON.stringify({ url, useGpt }),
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

export async function createCollection(name: string, description: string): Promise<Collection> {
  return request<Collection>('/api/collections', {
    method: 'POST',
    body: JSON.stringify({ name, description }),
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
