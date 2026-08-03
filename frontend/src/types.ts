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
  collections: { id: number; name: string }[];
}

export interface Collection {
  id: number;
  name: string;
  description: string;
  paperCount: number;
  createdAt: string;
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

export type SortOption = 'date-desc' | 'date-asc' | 'title-asc' | 'title-desc' | 'service';
export type ViewMode = 'card' | 'table';
export type SearchMode = 'keyword' | 'semantic';
