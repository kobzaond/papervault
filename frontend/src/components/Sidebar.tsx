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
} from '@heroicons/react/24/outline';
import { Collection } from '../types';
import { createCollection, updateCollection, deleteCollection } from '../api';

interface SidebarProps {
  collections: Collection[];
  selectedCollectionId: number | 'unsorted' | null;
  onSelectCollection: (id: number | 'unsorted' | null) => void;
  totalPaperCount: number;
  unsortedCount: number;
  onCollectionsChanged: () => void;
  onDropPaperToCollection?: (paperId: number, collectionId: number) => void;
}

export default function Sidebar({
  collections,
  selectedCollectionId,
  onSelectCollection,
  totalPaperCount,
  unsortedCount,
  onCollectionsChanged,
  onDropPaperToCollection,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [contextMenu, setContextMenu] = useState<{ id: number; x: number; y: number } | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await createCollection(newName.trim(), newDescription.trim());
      setNewName('');
      setNewDescription('');
      setShowNewForm(false);
      onCollectionsChanged();
    } catch (err) {
      console.error('Failed to create collection:', err);
    } finally {
      setCreating(false);
    }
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
                onClick={() => setShowNewForm(true)}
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
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Collection name"
                      className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-gray-500 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCreate();
                        if (e.key === 'Escape') setShowNewForm(false);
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
                        if (e.key === 'Escape') setShowNewForm(false);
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

            {/* Collections list */}
            <div className="space-y-0.5">
              {collections.map((collection) => (
                <div key={collection.id}>
                  {editingId === collection.id ? (
                    <div className="px-1 py-1">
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
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
                        dragOverId === collection.id
                          ? 'bg-primary-200 dark:bg-primary-800/40 ring-2 ring-primary-400 text-primary-700 dark:text-primary-300'
                          : selectedCollectionId === collection.id
                            ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                            : 'text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                      }`}
                    >
                      <FolderIcon className="h-4 w-4 flex-shrink-0" />
                      <span className="flex-1 text-left truncate">{collection.name}</span>
                      <span className="text-xs text-gray-400 dark:text-gray-500">
                        {collection.paperCount}
                      </span>
                    </button>
                  )}
                </div>
              ))}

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

      {/* Context menu */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="fixed z-50 bg-white dark:bg-gray-700 rounded-lg shadow-lg border border-gray-200 dark:border-gray-600 py-1 min-w-[120px]"
          style={{ top: contextMenu.y, left: contextMenu.x }}
        >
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
            onClick={() => handleDelete(contextMenu.id)}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
          >
            <TrashIcon className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      )}
    </motion.aside>
  );
}
