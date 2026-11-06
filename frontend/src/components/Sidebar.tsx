import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FolderIcon,
  PlusIcon,
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  DocumentTextIcon,
  PencilIcon,
  TrashIcon,
  XMarkIcon,
  CheckIcon,
  ChevronRightIcon,
  FolderPlusIcon,
  Square2StackIcon,
  LinkIcon,
} from '@heroicons/react/24/outline';
import { Collection, Workspace } from '../types';
import { createCollection, updateCollection, deleteCollection, createWorkspace, updateWorkspace, deleteWorkspace, setDefaultWorkspace } from '../api';

interface SidebarProps {
  collections: Collection[];
  selectedCollectionId: number | 'unsorted' | null;
  onSelectCollection: (id: number | 'unsorted' | null) => void;
  totalPaperCount: number;
  unsortedCount: number;
  onCollectionsChanged: () => void;
  onDropPaperToCollection?: (paperId: number, collectionId: number) => void;
  workspaces: Workspace[];
  activeWorkspaceId: number | null;
  onWorkspaceChange: (id: number) => void;
  onWorkspacesChanged: () => void;
  onShareCollection?: (collectionId: number) => void;
}

function buildTree(collections: Collection[]): Collection[] {
  const map = new Map<number, Collection>();
  const roots: Collection[] = [];

  collections.forEach((c) => {
    map.set(c.id, { ...c, children: [] });
  });

  map.forEach((c) => {
    if (c.parentId && map.has(c.parentId)) {
      map.get(c.parentId)!.children!.push(c);
    } else {
      roots.push(c);
    }
  });

  return roots;
}

export default function Sidebar({
  collections,
  selectedCollectionId,
  onSelectCollection,
  totalPaperCount,
  unsortedCount,
  onCollectionsChanged,
  onDropPaperToCollection,
  workspaces,
  activeWorkspaceId,
  onWorkspaceChange,
  onWorkspacesChanged,
  onShareCollection,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newParentId, setNewParentId] = useState<number | null>(null);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [contextMenu, setContextMenu] = useState<{ id: number; x: number; y: number } | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState(false);
  const [showNewWorkspaceForm, setShowNewWorkspaceForm] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [wsContextMenu, setWsContextMenu] = useState<{ id: number; x: number; y: number } | null>(null);
  const [editingWsId, setEditingWsId] = useState<number | null>(null);
  const [editWsName, setEditWsName] = useState('');
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const wsContextMenuRef = useRef<HTMLDivElement>(null);
  const wsDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
      if (wsContextMenuRef.current && !wsContextMenuRef.current.contains(e.target as Node)) {
        setWsContextMenu(null);
      }
      if (wsDropdownRef.current && !wsDropdownRef.current.contains(e.target as Node)) {
        setShowWorkspaceMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleExpanded = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await createCollection(newName.trim(), newDescription.trim(), newParentId, activeWorkspaceId);
      setNewName('');
      setNewDescription('');
      setShowNewForm(false);
      setNewParentId(null);
      if (newParentId) {
        setExpandedIds((prev) => new Set(prev).add(newParentId));
      }
      onCollectionsChanged();
    } catch (err) {
      console.error('Failed to create collection:', err);
    } finally {
      setCreating(false);
    }
  };

  const handleCreateWorkspace = async () => {
    if (!newWsName.trim()) return;
    try {
      const ws = await createWorkspace(newWsName.trim(), '');
      setNewWsName('');
      setShowNewWorkspaceForm(false);
      onWorkspacesChanged();
      onWorkspaceChange(ws.id);
    } catch (err) {
      console.error('Failed to create workspace:', err);
    }
  };

  const handleRenameWorkspace = async (id: number) => {
    if (!editWsName.trim()) return;
    try {
      await updateWorkspace(id, editWsName.trim(), '');
      setEditingWsId(null);
      onWorkspacesChanged();
    } catch (err) {
      console.error('Failed to rename workspace:', err);
    }
  };

  const handleDeleteWorkspace = async (id: number) => {
    if (!confirm('Delete this workspace? Papers and collections will move to the default workspace.')) return;
    try {
      await deleteWorkspace(id);
      onWorkspacesChanged();
      const defaultWs = workspaces.find(w => w.isDefault);
      if (defaultWs && defaultWs.id !== id) {
        onWorkspaceChange(defaultWs.id);
      }
    } catch (err) {
      console.error('Failed to delete workspace:', err);
    }
    setWsContextMenu(null);
  };

  const handleSetDefault = async (id: number) => {
    try {
      await setDefaultWorkspace(id);
      onWorkspacesChanged();
    } catch (err) {
      console.error('Failed to set default workspace:', err);
    }
    setWsContextMenu(null);
  };

  const handleRename = async (id: number) => {
    if (!editName.trim()) return;
    try {
      await updateCollection(id, editName.trim(), editDescription.trim());
      setEditingId(null);
      onCollectionsChanged();
    } catch (err) {
      console.error('Failed to rename collection:', err);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to delete this collection? Papers will not be deleted.')) return;
    try {
      await deleteCollection(id);
      if (selectedCollectionId === id) {
        onSelectCollection(null);
      }
      onCollectionsChanged();
    } catch (err) {
      console.error('Failed to delete collection:', err);
    }
    setContextMenu(null);
  };

  const handleContextMenu = (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    setContextMenu({ id, x: e.clientX, y: e.clientY });
  };

  const startEdit = (collection: Collection) => {
    setEditingId(collection.id);
    setEditName(collection.name);
    setEditDescription(collection.description);
    setContextMenu(null);
  };

  const startCreateSub = (parentId: number) => {
    setNewParentId(parentId);
    setShowNewForm(true);
    setContextMenu(null);
  };

  const tree = buildTree(collections);

  const renderCollectionItem = (collection: Collection, depth: number) => {
    const hasChildren = collection.children && collection.children.length > 0;
    const isExpanded = expandedIds.has(collection.id);

    return (
      <div key={collection.id}>
        {editingId === collection.id ? (
          <div className="px-1 py-1" style={{ paddingLeft: `${depth * 12 + 4}px` }}>
            <div className="p-2 bg-white dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600 space-y-2">
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-gray-500 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-primary-500"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRename(collection.id);
                  if (e.key === 'Escape') setEditingId(null);
                }}
              />
              <input
                type="text"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder="Description"
                className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-gray-500 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRename(collection.id);
                  if (e.key === 'Escape') setEditingId(null);
                }}
              />
              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleRename(collection.id)}
                  className="p-1 text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 rounded transition-colors"
                >
                  <CheckIcon className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setEditingId(null)}
                  className="p-1 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-600 rounded transition-colors"
                >
                  <XMarkIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`flex items-center gap-0.5 rounded-lg text-sm transition-colors overflow-hidden ${
              dragOverId === collection.id
                ? 'bg-primary-200 dark:bg-primary-800/40 ring-2 ring-primary-400 text-primary-700 dark:text-primary-300'
                : selectedCollectionId === collection.id
                  ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                  : 'text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
            style={{ paddingLeft: `${depth * 12 + 4}px` }}
          >
            {hasChildren ? (
              <button
                onClick={(e) => { e.stopPropagation(); toggleExpanded(collection.id); }}
                className="p-0.5 flex-shrink-0 rounded hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
              >
                <ChevronRightIcon
                  className={`h-3 w-3 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                />
              </button>
            ) : (
              <span className="w-4 flex-shrink-0" />
            )}
            <button
              onClick={() => onSelectCollection(collection.id)}
              onContextMenu={(e) => handleContextMenu(e, collection.id)}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setDragOverId(collection.id);
              }}
              onDragLeave={() => setDragOverId(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverId(null);
                const paperId = e.dataTransfer.getData('application/paper-id');
                if (paperId && onDropPaperToCollection) {
                  onDropPaperToCollection(Number(paperId), collection.id);
                }
              }}
              className="flex-1 min-w-0 flex items-center gap-2 px-2 py-2 rounded-lg text-left"
            >
              <FolderIcon className="h-4 w-4 flex-shrink-0" />
              <span className="flex-1 min-w-0 truncate">{collection.name}</span>
              <span className="text-xs text-gray-400 dark:text-gray-500 flex-shrink-0 tabular-nums">
                {collection.paperCount}
              </span>
            </button>
          </div>
        )}
        {hasChildren && isExpanded && (
          <div>
            {collection.children!.map((child) => renderCollectionItem(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <motion.aside
      animate={{ width: collapsed ? 48 : 250 }}
      transition={{ duration: 0.2, ease: 'easeInOut' }}
      className="flex-shrink-0 h-full bg-gray-50 dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700 flex flex-col overflow-hidden"
    >
      {/* Collapse toggle */}
      <div className="flex items-center justify-end p-2 border-b border-gray-200 dark:border-gray-700">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <ChevronDoubleRightIcon className="h-4 w-4" />
          ) : (
            <ChevronDoubleLeftIcon className="h-4 w-4" />
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="flex-1 overflow-y-auto">
          {/* Workspace selector */}
          <div className="px-2 pt-2 pb-2 border-b border-gray-200 dark:border-gray-700">
            <div className="relative" ref={wsDropdownRef}>
              <button
                onClick={() => setShowWorkspaceMenu(!showWorkspaceMenu)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
              >
                <Square2StackIcon className="h-4 w-4 flex-shrink-0 text-primary-500" />
                <span className="flex-1 text-left truncate min-w-0">
                  {workspaces.find(w => w.id === activeWorkspaceId)?.name || 'Workspace'}
                </span>
                <ChevronRightIcon className={`h-3 w-3 flex-shrink-0 transition-transform ${showWorkspaceMenu ? 'rotate-90' : ''}`} />
              </button>

              {showWorkspaceMenu && (
                <div className="absolute top-full left-0 right-0 mt-1 z-40 bg-white dark:bg-gray-700 rounded-lg shadow-lg border border-gray-200 dark:border-gray-600 py-1 max-h-60 overflow-y-auto">
                  {workspaces.map((ws) => (
                    <div key={ws.id}>
                      {editingWsId === ws.id ? (
                        <div className="px-2 py-1">
                          <input
                            type="text"
                            value={editWsName}
                            onChange={(e) => setEditWsName(e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-gray-500 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-primary-500"
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleRenameWorkspace(ws.id);
                              if (e.key === 'Escape') setEditingWsId(null);
                            }}
                          />
                        </div>
                      ) : (
                        <button
                          onClick={() => { onWorkspaceChange(ws.id); setShowWorkspaceMenu(false); }}
                          onContextMenu={(e) => { e.preventDefault(); setWsContextMenu({ id: ws.id, x: e.clientX, y: e.clientY }); }}
                          className={`w-full flex items-center gap-2 px-3 py-1.5 text-sm transition-colors ${
                            ws.id === activeWorkspaceId
                              ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300'
                              : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600'
                          }`}
                        >
                          <span className="flex-1 text-left truncate">{ws.name}</span>
                          {ws.isDefault && (
                            <span className="text-[10px] text-gray-400 dark:text-gray-500 flex-shrink-0">default</span>
                          )}
                        </button>
                      )}
                    </div>
                  ))}
                  <div className="border-t border-gray-200 dark:border-gray-600 mt-1 pt-1">
                    {showNewWorkspaceForm ? (
                      <div className="px-2 py-1 space-y-1">
                        <input
                          type="text"
                          value={newWsName}
                          onChange={(e) => setNewWsName(e.target.value)}
                          placeholder="Workspace name"
                          className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-gray-500 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleCreateWorkspace();
                            if (e.key === 'Escape') { setShowNewWorkspaceForm(false); setNewWsName(''); }
                          }}
                        />
                        <div className="flex gap-1">
                          <button onClick={handleCreateWorkspace} disabled={!newWsName.trim()} className="flex-1 px-2 py-0.5 text-xs font-medium text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-50 rounded">Create</button>
                          <button onClick={() => { setShowNewWorkspaceForm(false); setNewWsName(''); }} className="px-2 py-0.5 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-600 rounded">Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setShowNewWorkspaceForm(true)}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
                      >
                        <PlusIcon className="h-3.5 w-3.5" />
                        New workspace
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* All Papers */}
          <div className="px-2 pt-2 space-y-0.5">
            <button
              onClick={() => onSelectCollection(null)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                selectedCollectionId === null
                  ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                  : 'text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              <DocumentTextIcon className="h-4 w-4 flex-shrink-0" />
              <span className="flex-1 text-left truncate">All Papers</span>
              <span className="text-xs text-gray-400 dark:text-gray-500">{totalPaperCount}</span>
            </button>
            <button
              onClick={() => onSelectCollection('unsorted')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
                selectedCollectionId === 'unsorted'
                  ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                  : 'text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              <FolderIcon className="h-4 w-4 flex-shrink-0" />
              <span className="flex-1 text-left truncate">Unsorted</span>
              <span className="text-xs text-gray-400 dark:text-gray-500">{unsortedCount}</span>
            </button>
          </div>

          {/* Collections section */}
          <div className="px-2 pt-4">
            <div className="flex items-center justify-between px-3 mb-1">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                Collections
              </span>
              <button
                onClick={() => { setNewParentId(null); setShowNewForm(true); }}
                className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors"
                title="New collection"
              >
                <PlusIcon className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* New collection form */}
            <AnimatePresence>
              {showNewForm && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden px-1 mb-1"
                >
                  <div className="p-2 bg-white dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600 space-y-2">
                    {newParentId && (
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Subcollection of: <span className="font-medium text-gray-700 dark:text-gray-200">{collections.find(c => c.id === newParentId)?.name}</span>
                      </p>
                    )}
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder={newParentId ? "Subcollection name" : "Collection name"}
                      className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-gray-500 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCreate();
                        if (e.key === 'Escape') { setShowNewForm(false); setNewParentId(null); }
                      }}
                    />
                    <input
                      type="text"
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      placeholder="Description (optional)"
                      className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-gray-500 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCreate();
                        if (e.key === 'Escape') { setShowNewForm(false); setNewParentId(null); }
                      }}
                    />
                    <div className="flex items-center gap-1">
                      <button
                        onClick={handleCreate}
                        disabled={creating || !newName.trim()}
                        className="flex-1 px-2 py-1 text-xs font-medium text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-50 rounded transition-colors"
                      >
                        {creating ? 'Creating...' : 'Create'}
                      </button>
                      <button
                        onClick={() => {
                          setShowNewForm(false);
                          setNewName('');
                          setNewDescription('');
                          setNewParentId(null);
                        }}
                        className="px-2 py-1 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-600 rounded transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Collections tree */}
            <div className="space-y-0.5">
              {tree.map((collection) => renderCollectionItem(collection, 0))}

              {collections.length === 0 && !showNewForm && (
                <p className="px-3 py-2 text-xs text-gray-400 dark:text-gray-500 italic">
                  No collections yet
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {collapsed && (
        <div className="flex-1 flex flex-col items-center pt-2 gap-1">
          <button
            onClick={() => onSelectCollection(null)}
            className={`p-2 rounded-lg transition-colors ${
              selectedCollectionId === null
                ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                : 'text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
            title="All Papers"
          >
            <DocumentTextIcon className="h-4 w-4" />
          </button>
          <button
            onClick={() => onSelectCollection('unsorted')}
            className={`p-2 rounded-lg transition-colors ${
              selectedCollectionId === 'unsorted'
                ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                : 'text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
            title="Unsorted"
          >
            <FolderIcon className="h-4 w-4" />
          </button>
          {collections.map((collection) => (
            <button
              key={collection.id}
              onClick={() => onSelectCollection(collection.id)}
              className={`p-2 rounded-lg transition-colors ${
                selectedCollectionId === collection.id
                  ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                  : 'text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700'
              }`}
              title={collection.name}
            >
              <FolderIcon className="h-4 w-4" />
            </button>
          ))}
        </div>
      )}

      {/* Collection context menu */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="fixed z-50 bg-white dark:bg-gray-700 rounded-lg shadow-lg border border-gray-200 dark:border-gray-600 py-1 min-w-[140px]"
          style={{ top: contextMenu.y, left: contextMenu.x }}
        >
          <button
            onClick={() => startCreateSub(contextMenu.id)}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
          >
            <FolderPlusIcon className="h-3.5 w-3.5" />
            New subcollection
          </button>
          <button
            onClick={() => {
              const col = collections.find((c) => c.id === contextMenu.id);
              if (col) startEdit(col);
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
          >
            <PencilIcon className="h-3.5 w-3.5" />
            Rename
          </button>
          <button
            onClick={() => { onShareCollection?.(contextMenu.id); setContextMenu(null); }}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
          >
            <LinkIcon className="h-3.5 w-3.5" />
            Share
          </button>
          <button
            onClick={() => handleDelete(contextMenu.id)}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
          >
            <TrashIcon className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      )}

      {/* Workspace context menu */}
      {wsContextMenu && (
        <div
          ref={wsContextMenuRef}
          className="fixed z-50 bg-white dark:bg-gray-700 rounded-lg shadow-lg border border-gray-200 dark:border-gray-600 py-1 min-w-[140px]"
          style={{ top: wsContextMenu.y, left: wsContextMenu.x }}
        >
          <button
            onClick={() => {
              const ws = workspaces.find(w => w.id === wsContextMenu.id);
              if (ws) { setEditingWsId(ws.id); setEditWsName(ws.name); }
              setWsContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
          >
            <PencilIcon className="h-3.5 w-3.5" />
            Rename
          </button>
          <button
            onClick={() => handleSetDefault(wsContextMenu.id)}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
          >
            <CheckIcon className="h-3.5 w-3.5" />
            Set as default
          </button>
          {!workspaces.find(w => w.id === wsContextMenu.id)?.isDefault && (
            <button
              onClick={() => handleDeleteWorkspace(wsContextMenu.id)}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
            >
              <TrashIcon className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      )}
    </motion.aside>
  );
}
