import { useState, useEffect, useCallback, useRef } from 'react';
import { Paper, Collection, Settings, SortOption, ViewMode, SearchMode } from './types';
import {
  fetchPapers,
  fetchUnsortedPapers,
  fetchServices,
  fetchSettings,
  deletePaper,
  updatePaper,
  fetchCollections,
  fetchCollectionPapers,
  addPaperToCollection,
  semanticSearch,
  fetchPaper,
} from './api';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import CardView from './components/CardView';
import TableView from './components/TableView';
import PaperDetail from './components/PaperDetail';
import AddPaperDialog from './components/AddPaperDialog';
import EditPaperDialog from './components/EditPaperDialog';
import SettingsDialog from './components/SettingsDialog';
import AddToCollectionDialog from './components/AddToCollectionDialog';
import CollectionNotes from './components/CollectionNotes';

function App() {
  const [papers, setPapers] = useState<Paper[]>([]);
  const [services, setServices] = useState<string[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [serviceFilter, setServiceFilter] = useState('');
  const [sortOption, setSortOption] = useState<SortOption>('date-desc');
  const [viewMode, setViewMode] = useState<ViewMode>('card');
  const [searchMode, setSearchMode] = useState<SearchMode>('keyword');
  const [semanticAvailable, setSemanticAvailable] = useState(true);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [collections, setCollections] = useState<Collection[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<number | 'unsorted' | null>('unsorted');

  const [selectedPaper, setSelectedPaper] = useState<Paper | null>(null);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingPaper, setEditingPaper] = useState<Paper | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [collectionDialogPaper, setCollectionDialogPaper] = useState<Paper | null>(null);

  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadCollections = useCallback(async () => {
    try {
      const data = await fetchCollections();
      setCollections(data);
    } catch (err) {
      console.error('Failed to load collections:', err);
    }
  }, []);

  const filterByDate = useCallback((papers: Paper[]) => {
    if (!dateFrom && !dateTo) return papers;
    return papers.filter((p) => {
      const d = p.dateAdded.slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      return true;
    });
  }, [dateFrom, dateTo]);

  const loadPapers = useCallback(async () => {
    try {
      setError(null);

      if (selectedCollectionId === 'unsorted') {
        const data = await fetchUnsortedPapers({
          search: searchQuery || undefined,
          sort: sortOption,
        });
        setPapers(filterByDate(data));
      } else if (selectedCollectionId !== null) {
        try {
          const data = await fetchCollectionPapers(selectedCollectionId, {
            search: searchQuery || undefined,
            sort: sortOption,
          });
          setPapers(filterByDate(data));
        } catch {
          setSelectedCollectionId(null);
          const data = await fetchPapers({
            search: searchQuery || undefined,
            service: serviceFilter || undefined,
            sort: sortOption,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
          });
          setPapers(data);
        }
      } else if (searchMode === 'semantic' && searchQuery.trim()) {
        try {
          const results = await semanticSearch(searchQuery.trim());
          setSemanticAvailable(true);
          if (results.length === 0) {
            setPapers([]);
          } else {
            const paperPromises = results.map((r: { id: number; score: number }) => fetchPaper(r.id).catch(() => null));
            const fetchedPapers = await Promise.all(paperPromises);
            const validPapers = fetchedPapers.filter((p): p is Paper => p !== null);
            const scoreMap = new Map(results.map((r: { id: number; score: number }) => [r.id, r.score]));
            validPapers.sort((a, b) => (scoreMap.get(b.id) || 0) - (scoreMap.get(a.id) || 0));
            let filtered = serviceFilter
              ? validPapers.filter((p) => p.serviceName === serviceFilter)
              : validPapers;
            filtered = filterByDate(filtered);
            setPapers(filtered);
          }
        } catch {
          setSemanticAvailable(false);
          const data = await fetchPapers({
            search: searchQuery || undefined,
            service: serviceFilter || undefined,
            sort: sortOption,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
          });
          setPapers(data);
        }
      } else {
        const data = await fetchPapers({
          search: searchQuery || undefined,
          service: serviceFilter || undefined,
          sort: sortOption,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        });
        setPapers(data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load papers');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, serviceFilter, sortOption, selectedCollectionId, searchMode, dateFrom, dateTo, filterByDate]);

  const loadServices = useCallback(async () => {
    try {
      const data = await fetchServices();
      setServices(data);
    } catch (err) {
      console.error('Failed to load services:', err);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const data = await fetchSettings();
      setSettings(data);
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
  }, []);

  const [totalPaperCount, setTotalPaperCount] = useState(0);
  const [unsortedCount, setUnsortedCount] = useState(0);

  const loadTotalCount = useCallback(async () => {
    try {
      const all = await fetchPapers({});
      setTotalPaperCount(all.length);
      const unsorted = await fetchUnsortedPapers({});
      setUnsortedCount(unsorted.length);
    } catch {
      // fallback
    }
  }, []);

  useEffect(() => {
    loadCollections();
    loadServices();
    loadSettings();
    loadTotalCount();
  }, [loadCollections, loadServices, loadSettings, loadTotalCount]);

  useEffect(() => {
    // Debounce search for semantic mode (it's more expensive)
    if (searchMode === 'semantic' && searchQuery.trim()) {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }
      searchDebounceRef.current = setTimeout(() => {
        setLoading(true);
        loadPapers();
      }, 400);
      return () => {
        if (searchDebounceRef.current) {
          clearTimeout(searchDebounceRef.current);
        }
      };
    } else {
      setLoading(true);
      loadPapers();
    }
  }, [loadPapers, searchMode, searchQuery]);

  const handlePaperAdded = () => {
    loadPapers();
    loadServices();
    loadCollections();
    loadTotalCount();
    setShowAddDialog(false);
    // Poll a few times to pick up the async AI summary
    const poll = (attempts: number) => {
      if (attempts <= 0) return;
      setTimeout(() => {
        loadPapers();
        poll(attempts - 1);
      }, 3000);
    };
    poll(5);
  };

  const handlePaperUpdated = (updatedPaper: Paper) => {
    setPapers((prev) =>
      prev.map((p) => (p.id === updatedPaper.id ? updatedPaper : p))
    );
    if (selectedPaper?.id === updatedPaper.id) {
      setSelectedPaper(updatedPaper);
    }
    setEditingPaper(null);
    loadServices();
  };

  const handleDeletePaper = async (id: number) => {
    if (!confirm('Are you sure you want to delete this paper?')) return;
    try {
      await deletePaper(id);
      setPapers((prev) => prev.filter((p) => p.id !== id));
      if (selectedPaper?.id === id) setSelectedPaper(null);
      loadServices();
      loadCollections();
      loadTotalCount();
    } catch (err) {
      console.error('Failed to delete paper:', err);
    }
  };

  const handleOpenLink = async (url: string) => {
    try {
      const { open } = await import('@tauri-apps/plugin-shell');
      await open(url);
    } catch {
      window.open(url, '_blank', 'noopener');
    }
  };

  const handleCollectionChanged = () => {
    loadCollections();
    loadPapers();
    loadTotalCount();
  };

  const handleAddToCollection = (paper: Paper) => {
    setCollectionDialogPaper(paper);
  };

  const handleDropPaperToCollection = async (paperId: number, collectionId: number) => {
    try {
      await addPaperToCollection(collectionId, paperId);
      loadPapers();
      loadCollections();
    } catch (err) {
      console.error('Failed to add paper to collection:', err);
    }
  };

  const handleUpdateMininote = async (paper: Paper, mininote: string) => {
    try {
      const updated = await updatePaper(paper.id, { mininote: mininote || null });
      setPapers((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      if (selectedPaper?.id === updated.id) setSelectedPaper(updated);
    } catch (err) {
      console.error('Failed to update mininote:', err);
    }
  };

  const handleToggleStar = async (paper: Paper) => {
    try {
      const updated = await updatePaper(paper.id, { starred: !paper.starred });
      setPapers((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      if (selectedPaper?.id === updated.id) setSelectedPaper(updated);
    } catch (err) {
      console.error('Failed to toggle star:', err);
    }
  };

  const handleToggleFlag = async (paper: Paper) => {
    try {
      const updated = await updatePaper(paper.id, { flagged: !paper.flagged });
      setPapers((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      if (selectedPaper?.id === updated.id) setSelectedPaper(updated);
    } catch (err) {
      console.error('Failed to toggle flag:', err);
    }
  };

  return (
    <div className="h-screen flex flex-col bg-gray-50 dark:bg-gray-900">
      <Header
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        serviceFilter={serviceFilter}
        onServiceFilterChange={setServiceFilter}
        services={services}
        sortOption={sortOption}
        onSortChange={setSortOption}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        searchMode={searchMode}
        onSearchModeChange={setSearchMode}
        semanticAvailable={semanticAvailable}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        collectionFilter={selectedCollectionId !== null ? String(selectedCollectionId) : ''}
        onCollectionFilterChange={(id) => setSelectedCollectionId(id === 'unsorted' ? 'unsorted' : id ? Number(id) : null)}
        collections={collections.map((c) => ({ id: c.id, name: c.name }))}
        onAddPaper={() => setShowAddDialog(true)}
        onOpenSettings={() => setShowSettings(true)}
      />

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <Sidebar
          collections={collections}
          selectedCollectionId={selectedCollectionId}
          onSelectCollection={setSelectedCollectionId}
          totalPaperCount={totalPaperCount}
          unsortedCount={unsortedCount}
          onCollectionsChanged={handleCollectionChanged}
          onDropPaperToCollection={handleDropPaperToCollection}
        />

        {/* Main content */}
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            {/* Collection header */}
            {selectedCollectionId === 'unsorted' && (
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Unsorted</h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                  Papers not assigned to any collection
                </p>
              </div>
            )}
            {selectedCollectionId !== null && selectedCollectionId !== 'unsorted' && (
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                  {collections.find((c) => c.id === selectedCollectionId)?.name || 'Collection'}
                </h2>
                {collections.find((c) => c.id === selectedCollectionId)?.description && (
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                    {collections.find((c) => c.id === selectedCollectionId)?.description}
                  </p>
                )}
              </div>
            )}

            {loading && (
              <div className="flex items-center justify-center py-20">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
              </div>
            )}

            {error && (
              <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 mb-6">
                <p className="text-red-700 dark:text-red-300 text-sm">{error}</p>
                <button
                  onClick={loadPapers}
                  className="mt-2 text-sm text-red-600 dark:text-red-400 underline hover:no-underline"
                >
                  Retry
                </button>
              </div>
            )}

            {!loading && !error && papers.length === 0 && (
              <div className="text-center py-20">
                <div className="text-gray-400 dark:text-gray-500 text-6xl mb-4">
                  {selectedCollectionId !== null ? '📂' : '📄'}
                </div>
                <h3 className="text-lg font-medium text-gray-600 dark:text-gray-400 mb-2">
                  {selectedCollectionId !== null ? 'No papers in this collection' : 'No papers found'}
                </h3>
                <p className="text-gray-500 dark:text-gray-500 mb-4">
                  {searchQuery || serviceFilter
                    ? 'Try adjusting your search or filters'
                    : selectedCollectionId !== null
                      ? 'Add papers to this collection from the paper cards'
                      : 'Add your first research paper to get started'}
                </p>
                {!searchQuery && !serviceFilter && selectedCollectionId === null && (
                  <button onClick={() => setShowAddDialog(true)} className="btn-primary">
                    Add Paper
                  </button>
                )}
              </div>
            )}

            {!loading && !error && papers.length > 0 && viewMode === 'card' && (
              <CardView
                papers={papers}
                onSelect={setSelectedPaper}
                onEdit={setEditingPaper}
                onDelete={handleDeletePaper}
                onOpenLink={handleOpenLink}
                onAddToCollection={handleAddToCollection}
                onToggleStar={handleToggleStar}
                onToggleFlag={handleToggleFlag}
                onUpdateMininote={handleUpdateMininote}
              />
            )}

            {!loading && !error && papers.length > 0 && viewMode === 'table' && (
              <TableView
                papers={papers}
                onSelect={setSelectedPaper}
                onEdit={setEditingPaper}
                onDelete={handleDeletePaper}
                onToggleStar={handleToggleStar}
                onToggleFlag={handleToggleFlag}
              />
            )}

            {/* Collection notes (markdown) */}
            {selectedCollectionId !== null && selectedCollectionId !== 'unsorted' && (
              <div className="mt-6 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm p-5">
                <CollectionNotes
                  collectionId={selectedCollectionId}
                  collectionName={collections.find((c) => c.id === selectedCollectionId)?.name || 'Collection'}
                />
              </div>
            )}
          </div>
        </main>
      </div>

      {selectedPaper && (
        <PaperDetail
          paper={selectedPaper}
          onClose={() => setSelectedPaper(null)}
          onEdit={() => {
            setEditingPaper(selectedPaper);
          }}
          onDelete={() => handleDeletePaper(selectedPaper.id)}
          onOpenLink={handleOpenLink}
          onPaperUpdated={handlePaperUpdated}
        />
      )}

      {showAddDialog && (
        <AddPaperDialog
          defaultUseGpt={settings?.useGpt ?? false}
          collectionId={selectedCollectionId !== null && selectedCollectionId !== 'unsorted' ? selectedCollectionId : null}
          onClose={() => setShowAddDialog(false)}
          onAdded={handlePaperAdded}
        />
      )}

      {editingPaper && (
        <EditPaperDialog
          paper={editingPaper}
          onClose={() => setEditingPaper(null)}
          onSaved={handlePaperUpdated}
        />
      )}

      {showSettings && (
        <SettingsDialog
          settings={settings}
          onClose={() => setShowSettings(false)}
          onSaved={(newSettings) => {
            setSettings(newSettings);
            setShowSettings(false);
          }}
        />
      )}

      {collectionDialogPaper && (
        <AddToCollectionDialog
          paper={collectionDialogPaper}
          collections={collections}
          onClose={() => setCollectionDialogPaper(null)}
          onChanged={handleCollectionChanged}
        />
      )}
    </div>
  );
}

export default App;
