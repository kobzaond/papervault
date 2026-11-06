import { useState, useEffect, useCallback, useRef } from 'react';
import { Paper, Collection, Settings, SortOption, ViewMode, SearchMode, Workspace } from './types';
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
  fetchWorkspaces,
  fetchWorkspacePapers,
  fetchWorkspaceUnsortedPapers,
  fetchWorkspaceCollections,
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
import MacroEditor from './components/MacroEditor';
import PaperViewer from './components/PaperViewer';
import ShareDialog from './components/ShareDialog';

interface TabInfo {
  id: string;
  type: 'main' | 'pdf';
  paper?: Paper;
  label: string;
}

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

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<number | null>(null);

  const [collections, setCollections] = useState<Collection[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<number | 'unsorted' | null>('unsorted');

  const [selectedPaper, setSelectedPaper] = useState<Paper | null>(null);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingPaper, setEditingPaper] = useState<Paper | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [collectionDialogPaper, setCollectionDialogPaper] = useState<Paper | null>(null);
  const [showMacros, setShowMacros] = useState(false);
  const [shareCollectionId, setShareCollectionId] = useState<number | null>(null);

  const [tabs, setTabs] = useState<TabInfo[]>(() => {
    try {
      const saved = localStorage.getItem('papervault-session');
      if (saved) {
        const session = JSON.parse(saved);
        if (Array.isArray(session.tabs) && session.tabs.length > 0) {
          return session.tabs;
        }
      }
    } catch { /* ignore */ }
    return [{ id: 'main', type: 'main', label: 'Papers' }];
  });
  const [activeTabId, setActiveTabId] = useState(() => {
    try {
      const saved = localStorage.getItem('papervault-session');
      if (saved) {
        const session = JSON.parse(saved);
        if (session.activeTabId) return session.activeTabId;
      }
    } catch { /* ignore */ }
    return 'main';
  });
  const [sessionRestored, setSessionRestored] = useState(false);

  // Restore paper data for saved PDF tabs
  useEffect(() => {
    if (sessionRestored) return;
    setSessionRestored(true);
    const pdfTabs = tabs.filter(t => t.type === 'pdf' && t.paper?.id);
    if (pdfTabs.length === 0) return;
    Promise.all(
      pdfTabs.map(t => fetchPaper(t.paper!.id).catch(() => null))
    ).then(results => {
      setTabs(prev => {
        const updated = prev.map(t => {
          if (t.type !== 'pdf') return t;
          const freshPaper = results.find(r => r && r.id === t.paper?.id);
          if (freshPaper) return { ...t, paper: freshPaper };
          return null;
        }).filter(Boolean) as TabInfo[];
        if (!updated.find(t => t.type === 'main')) {
          updated.unshift({ id: 'main', type: 'main', label: 'Papers' });
        }
        return updated;
      });
    });
  }, [sessionRestored, tabs]);

  // Persist session when tabs change
  useEffect(() => {
    const session = {
      tabs: tabs.map(t => t.type === 'pdf' ? { id: t.id, type: t.type, paper: { id: t.paper!.id, title: t.paper!.title, url: t.paper!.url }, label: t.label } : { id: t.id, type: t.type, label: t.label }),
      activeTabId,
    };
    localStorage.setItem('papervault-session', JSON.stringify(session));
  }, [tabs, activeTabId]);

  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openPdfTab = useCallback((paper: Paper) => {
    const tabId = `pdf-${paper.id}`;
    setTabs(prev => {
      if (prev.find(t => t.id === tabId)) return prev;
      return [...prev, { id: tabId, type: 'pdf', paper, label: paper.title.length > 30 ? paper.title.slice(0, 30) + '...' : paper.title }];
    });
    setActiveTabId(tabId);
  }, []);

  const closePdfTab = useCallback((tabId: string) => {
    setTabs(prev => prev.filter(t => t.id !== tabId));
    setActiveTabId((prev: string) => prev === tabId ? 'main' : prev);
  }, []);

  const clearSession = useCallback(() => {
    setTabs([{ id: 'main', type: 'main', label: 'Papers' }]);
    setActiveTabId('main');
    localStorage.removeItem('papervault-session');
  }, []);

  const loadWorkspaces = useCallback(async () => {
    try {
      const data = await fetchWorkspaces();
      setWorkspaces(data);
      if (!activeWorkspaceId && data.length > 0) {
        const defaultWs = data.find((w) => w.isDefault) || data[0];
        setActiveWorkspaceId(defaultWs.id);
      }
    } catch {
      // Workspace API not available — continue without workspaces
    }
  }, [activeWorkspaceId]);

  const loadCollections = useCallback(async () => {
    try {
      if (activeWorkspaceId) {
        try {
          const data = await fetchWorkspaceCollections(activeWorkspaceId);
          setCollections(data);
        } catch {
          const data = await fetchCollections();
          setCollections(data);
        }
      } else {
        const data = await fetchCollections();
        setCollections(data);
      }
    } catch (err) {
      console.error('Failed to load collections:', err);
    }
  }, [activeWorkspaceId]);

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
        let data: Paper[];
        if (activeWorkspaceId) {
          try {
            data = await fetchWorkspaceUnsortedPapers(activeWorkspaceId, {
              search: searchQuery || undefined,
              sort: sortOption,
            });
          } catch {
            data = await fetchUnsortedPapers({
              search: searchQuery || undefined,
              sort: sortOption,
            });
          }
        } else {
          data = await fetchUnsortedPapers({
            search: searchQuery || undefined,
            sort: sortOption,
          });
        }
        setPapers(filterByDate(data));
      } else if (selectedCollectionId !== null) {
        try {
          const data = await fetchCollectionPapers(selectedCollectionId, {
            search: searchQuery || undefined,
            sort: sortOption,
          });
          setPapers(filterByDate(data));
        } catch {
          setPapers([]);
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
            let validPapers = fetchedPapers.filter((p): p is Paper => p !== null);
            if (activeWorkspaceId) {
              validPapers = validPapers.filter((p) => p.workspaceId === activeWorkspaceId);
            }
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
          const data = activeWorkspaceId
            ? await fetchWorkspacePapers(activeWorkspaceId, {
                search: searchQuery || undefined,
                service: serviceFilter || undefined,
                sort: sortOption,
                dateFrom: dateFrom || undefined,
                dateTo: dateTo || undefined,
              })
            : await fetchPapers({
                search: searchQuery || undefined,
                service: serviceFilter || undefined,
                sort: sortOption,
                dateFrom: dateFrom || undefined,
                dateTo: dateTo || undefined,
              });
          setPapers(data);
        }
      } else {
        const data = activeWorkspaceId
          ? await fetchWorkspacePapers(activeWorkspaceId, {
              search: searchQuery || undefined,
              service: serviceFilter || undefined,
              sort: sortOption,
              dateFrom: dateFrom || undefined,
              dateTo: dateTo || undefined,
            })
          : await fetchPapers({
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
  }, [searchQuery, serviceFilter, sortOption, selectedCollectionId, searchMode, dateFrom, dateTo, filterByDate, activeWorkspaceId]);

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
      let all: Paper[];
      if (activeWorkspaceId) {
        try {
          all = await fetchWorkspacePapers(activeWorkspaceId, {});
        } catch {
          all = await fetchPapers({});
        }
      } else {
        all = await fetchPapers({});
      }
      setTotalPaperCount(all.length);

      let unsorted: Paper[];
      if (activeWorkspaceId) {
        try {
          unsorted = await fetchWorkspaceUnsortedPapers(activeWorkspaceId, {});
        } catch {
          unsorted = await fetchUnsortedPapers({});
        }
      } else {
        unsorted = await fetchUnsortedPapers({});
      }
      setUnsortedCount(unsorted.length);
    } catch {
      // fallback
    }
  }, [activeWorkspaceId]);

  useEffect(() => {
    loadWorkspaces();
    loadServices();
    loadSettings();
    loadCollections();
    loadTotalCount();
  }, [loadWorkspaces, loadServices, loadSettings, loadCollections, loadTotalCount]);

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
      {/* Tab bar */}
      {tabs.length > 1 && (
        <div className="flex items-center bg-gray-100 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-2 pt-1 gap-0.5 flex-shrink-0 overflow-x-auto">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTabId(tab.id)}
              className={`group flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-t-lg transition-colors max-w-[200px] ${
                activeTabId === tab.id
                  ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white border border-b-0 border-gray-200 dark:border-gray-700'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-200/50 dark:hover:bg-gray-700/50'
              }`}
            >
              <span className="truncate">{tab.label}</span>
              {tab.type === 'pdf' && (
                <span
                  onClick={(e) => { e.stopPropagation(); closePdfTab(tab.id); }}
                  className="ml-1 p-0.5 rounded hover:bg-gray-300 dark:hover:bg-gray-600 opacity-60 hover:opacity-100 flex-shrink-0"
                >
                  <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                </span>
              )}
            </button>
          ))}
          <button
            onClick={clearSession}
            className="ml-auto px-2 py-1 text-[10px] font-medium text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors flex-shrink-0"
            title="Close all tabs"
          >
            Clear session
          </button>
        </div>
      )}

      {/* Main tab content */}
      <div className={`flex-1 flex flex-col overflow-hidden ${activeTabId !== 'main' ? 'hidden' : ''}`}>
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
          onOpenMacros={() => setShowMacros(true)}
          onOpenSettings={() => setShowSettings(true)}
        />

        <div className="flex flex-1 overflow-hidden">
          <Sidebar
            collections={collections}
            selectedCollectionId={selectedCollectionId}
            onSelectCollection={setSelectedCollectionId}
            totalPaperCount={totalPaperCount}
            unsortedCount={unsortedCount}
            onCollectionsChanged={handleCollectionChanged}
            onDropPaperToCollection={handleDropPaperToCollection}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            onWorkspaceChange={(id) => {
              setActiveWorkspaceId(id);
              setSelectedCollectionId('unsorted');
            }}
            onWorkspacesChanged={loadWorkspaces}
            onShareCollection={setShareCollectionId}
          />

          <main className="flex-1 overflow-y-auto">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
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
      </div>

      {/* PDF tabs */}
      {tabs.filter(t => t.type === 'pdf').map(tab => (
        <div key={tab.id} className={`flex-1 flex flex-col overflow-hidden ${activeTabId !== tab.id ? 'hidden' : ''}`}>
          <PaperViewer
            paper={tab.paper!}
            onClose={() => closePdfTab(tab.id)}
            onOpenExternal={handleOpenLink}
          />
        </div>
      ))}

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
          onViewPaper={() => { openPdfTab(selectedPaper); setSelectedPaper(null); }}
        />
      )}

      {showAddDialog && (
        <AddPaperDialog
          defaultUseGpt={settings?.useGpt ?? false}
          collectionId={selectedCollectionId !== null && selectedCollectionId !== 'unsorted' ? selectedCollectionId : null}
          workspaceId={activeWorkspaceId}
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

      {showMacros && (
        <MacroEditor
          onClose={() => setShowMacros(false)}
          onDataChanged={() => { loadPapers(); loadCollections(); loadTotalCount(); }}
          onSelectPaper={async (id) => {
            try {
              const paper = await fetchPaper(id);
              setSelectedPaper(paper);
              setShowMacros(false);
            } catch { /* paper not found */ }
          }}
        />
      )}

      {shareCollectionId !== null && (
        <ShareDialog
          collectionId={shareCollectionId}
          collectionName={collections.find(c => c.id === shareCollectionId)?.name || 'Collection'}
          collectionDescription={collections.find(c => c.id === shareCollectionId)?.description || ''}
          onClose={() => setShareCollectionId(null)}
        />
      )}
    </div>
  );
}

export default App;
