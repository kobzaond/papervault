export interface Workspace {
  id: number;
  name: string;
  description: string;
  isDefault: boolean;
  createdAt: string;
}

export interface Paper {
  id: number;
  url: string;
  title: string;
  abstract: string;
  serviceName: string;
  faviconUrl: string | null;
  dateAdded: string;
  summary: string | null;
  notes: string | null;
  gptUsed: boolean;
  starred: boolean;
  flagged: boolean;
  mininote: string | null;
  workspaceId: number | null;
  collections: { id: number; name: string }[];
}

export interface Collection {
  id: number;
  name: string;
  description: string;
  parentId: number | null;
  workspaceId: number | null;
  paperCount: number;
  createdAt: string;
  children?: Collection[];
}

export interface Settings {
  openaiApiKey: string;
  useGpt: boolean;
  gptModel: string;
}

export interface CollectionNote {
  id: number;
  collectionId: number;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaperMacro {
  id: number;
  name: string;
  description: string;
  code: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShareToken {
  id: number;
  token: string;
  collectionId: number;
  label: string;
  createdAt: string;
  lastAccessedAt: string | null;
  expiresAt: string | null;
  remoteUrl: string | null;
  revoked: boolean;
}

export type SortOption = 'date-desc' | 'date-asc' | 'title-asc' | 'title-desc' | 'service';
export type ViewMode = 'card' | 'table';
export type SearchMode = 'keyword' | 'semantic';
