import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  XMarkIcon,
  FolderIcon,
  PlusIcon,
} from '@heroicons/react/24/outline';
import { Collection, Paper } from '../types';
import {
  addPaperToCollection,
  removePaperFromCollection,
  createCollection,
} from '../api';

interface AddToCollectionDialogProps {
  paper: Paper;
  collections: Collection[];
  onClose: () => void;
  onChanged: () => void;
}

export default function AddToCollectionDialog({
  paper,
  collections,
  onClose,
  onChanged,
}: AddToCollectionDialogProps) {
  const [checkedIds, setCheckedIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState<number | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const ids = new Set(paper.collections.map((c) => c.id));
    setCheckedIds(ids);
  }, [paper]);

  const handleToggle = async (collectionId: number) => {
    setLoading(collectionId);
    try {
      if (checkedIds.has(collectionId)) {
        await removePaperFromCollection(collectionId, paper.id);
        setCheckedIds((prev) => {
          const next = new Set(prev);
          next.delete(collectionId);
          return next;
        });
      } else {
        await addPaperToCollection(collectionId, paper.id);
        setCheckedIds((prev) => {
          const next = new Set(prev);
          next.add(collectionId);
          return next;
        });
      }
      onChanged();
    } catch (err) {
      console.error('Failed to update collection membership:', err);
    } finally {
      setLoading(null);
    }
  };

  const handleCreateAndAdd = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const newCollection = await createCollection(newName.trim(), newDescription.trim());
      await addPaperToCollection(newCollection.id, paper.id);
      setCheckedIds((prev) => {
        const next = new Set(prev);
        next.add(newCollection.id);
        return next;
      });
      setNewName('');
      setNewDescription('');
      setShowNewForm(false);
      onChanged();
    } catch (err) {
      console.error('Failed to create collection:', err);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="modal-content max-w-sm"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
            Add to Collection
          </h2>
          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Paper title */}
        <div className="px-5 py-2 bg-gray-50 dark:bg-gray-700/50 border-b border-gray-200 dark:border-gray-700">
          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{paper.title}</p>
        </div>

        {/* Collections list */}
        <div className="px-5 py-3 max-h-60 overflow-y-auto space-y-1">
          {collections.length === 0 && !showNewForm && (
            <p className="text-sm text-gray-400 dark:text-gray-500 italic py-2">
              No collections yet. Create one below.
            </p>
          )}
          {collections.map((collection) => (
            <label
              key={collection.id}
              className="flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer transition-colors"
            >
              <input
                type="checkbox"
                checked={checkedIds.has(collection.id)}
                onChange={() => handleToggle(collection.id)}
                disabled={loading === collection.id}
                className="w-4 h-4 text-primary-600 border-gray-300 dark:border-gray-600 rounded focus:ring-primary-500"
              />
              <FolderIcon className="h-4 w-4 text-gray-400 flex-shrink-0" />
              <span className="flex-1 text-sm text-gray-700 dark:text-gray-200 truncate">
                {collection.name}
              </span>
              {loading === collection.id && (
                <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-primary-600" />
              )}
            </label>
          ))}
        </div>

        {/* New collection inline form */}
        <div className="px-5 py-3 border-t border-gray-200 dark:border-gray-700">
          {showNewForm ? (
            <div className="space-y-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Collection name"
                className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-gray-500 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateAndAdd();
                  if (e.key === 'Escape') setShowNewForm(false);
                }}
              />
              <input
                type="text"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Description (optional)"
                className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-gray-500 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateAndAdd();
                  if (e.key === 'Escape') setShowNewForm(false);
                }}
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCreateAndAdd}
                  disabled={creating || !newName.trim()}
                  className="flex-1 px-3 py-1.5 text-xs font-medium text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-50 rounded-lg transition-colors"
                >
                  {creating ? 'Creating...' : 'Create & Add'}
                </button>
                <button
                  onClick={() => {
                    setShowNewForm(false);
                    setNewName('');
                    setNewDescription('');
                  }}
                  className="px-3 py-1.5 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-600 rounded-lg transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowNewForm(true)}
              className="w-full flex items-center gap-2 px-2 py-1.5 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
            >
              <PlusIcon className="h-4 w-4" />
              New collection
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
