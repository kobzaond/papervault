import { useState, useEffect, useCallback } from 'react';
import { Paper, SortOption } from '../types';
import { fetchSharedCollection, fetchSharedPapers, addSharedPaper, deleteSharedPaper } from '../api';
import CardView from './CardView';

interface SharedCollectionViewProps {
  token: string;
}

export default function SharedCollectionView({ token }: SharedCollectionViewProps) {
  const [collectionName, setCollectionName] = useState('');
  const [collectionDesc, setCollectionDesc] = useState('');
  const [papers, setPapers] = useState<Paper[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<SortOption>('date-desc');
  const [showAddForm, setShowAddForm] = useState(false);
  const [addUrl, setAddUrl] = useState('');
  const [adding, setAdding] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      if (!searchQuery) {
        const data = await fetchSharedCollection(token);
        setCollectionName(data.collection.name);
        setCollectionDesc(data.collection.description || '');
        setPapers(data.papers);
      } else {
        const data = await fetchSharedPapers(token, { search: searchQuery, sort: sortOption });
        setPapers(data);
      }
    } catch {
      setError('This share link is invalid or has been revoked.');
    } finally {
      setLoading(false);
    }
  }, [token, searchQuery, sortOption]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddPaper = async () => {
    if (!addUrl.trim()) return;
    setAdding(true);
    try {
      const paper = await addSharedPaper(token, addUrl.trim());
      setPapers(prev => [paper, ...prev]);
      setAddUrl('');
      setShowAddForm(false);
    } catch { /* ignore */ }
    setAdding(false);
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this paper from the shared collection?')) return;
    try {
      await deleteSharedPaper(token, id);
      setPapers(prev => prev.filter(p => p.id !== id));
    } catch { /* ignore */ }
  };

  const handleOpenLink = (url: string) => {
    window.open(url, '_blank', 'noopener');
  };

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 p-4">
        <div className="bg-white dark:bg-gray-800 rounded-xl p-8 max-w-md text-center shadow-lg">
          <div className="text-4xl mb-4">🔗</div>
          <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-200 mb-2">Link Invalid</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-gray-900 dark:text-white">
                {collectionName || 'Shared Collection'}
              </h1>
              <span className="px-2 py-0.5 text-[10px] font-medium bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 rounded-full">
                Shared
              </span>
            </div>
            {collectionDesc && (
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{collectionDesc}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search..."
              className="px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 w-48 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
            <select
              value={sortOption}
              onChange={e => setSortOption(e.target.value as SortOption)}
              className="px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300"
            >
              <option value="date-desc">Newest</option>
              <option value="date-asc">Oldest</option>
              <option value="title-asc">Title A-Z</option>
              <option value="title-desc">Title Z-A</option>
            </select>
            <button
              onClick={() => setShowAddForm(!showAddForm)}
              className="px-3 py-1.5 text-sm font-medium bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
            >
              + Add Paper
            </button>
          </div>
        </div>

        {showAddForm && (
          <div className="max-w-6xl mx-auto mt-3 flex gap-2">
            <input
              type="url"
              value={addUrl}
              onChange={e => setAddUrl(e.target.value)}
              placeholder="Paper URL (arxiv, acl, etc.)"
              className="flex-1 px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-primary-500"
              onKeyDown={e => { if (e.key === 'Enter') handleAddPaper(); }}
              autoFocus
            />
            <button
              onClick={handleAddPaper}
              disabled={adding || !addUrl.trim()}
              className="px-4 py-1.5 text-sm font-medium bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 transition-colors"
            >
              {adding ? 'Adding...' : 'Add'}
            </button>
          </div>
        )}
      </header>

      {/* Content */}
      <main className="max-w-6xl mx-auto px-6 py-6">
        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
          </div>
        )}

        {!loading && papers.length === 0 && (
          <div className="text-center py-20">
            <div className="text-gray-400 text-5xl mb-4">📂</div>
            <p className="text-gray-500 dark:text-gray-400">
              {searchQuery ? 'No papers match your search' : 'This collection is empty'}
            </p>
          </div>
        )}

        {!loading && papers.length > 0 && (
          <CardView
            papers={papers}
            onSelect={() => {}}
            onEdit={() => {}}
            onDelete={handleDelete}
            onOpenLink={handleOpenLink}
            onAddToCollection={() => {}}
            onToggleStar={() => {}}
            onToggleFlag={() => {}}
            onUpdateMininote={() => {}}
          />
        )}
      </main>
    </div>
  );
}
