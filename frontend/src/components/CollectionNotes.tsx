import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  PlusIcon,
  PencilSquareIcon,
  TrashIcon,
  DocumentTextIcon,
  ArrowLeftIcon,
} from '@heroicons/react/24/outline';
import { CollectionNote } from '../types';
import { fetchCollectionNotes, createNote, updateNote, deleteNote } from '../api';

interface CollectionNotesProps {
  collectionId: number;
  collectionName: string;
}

export default function CollectionNotes({ collectionId, collectionName }: CollectionNotesProps) {
  const [notes, setNotes] = useState<CollectionNote[]>([]);
  const [selectedNote, setSelectedNote] = useState<CollectionNote | null>(null);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadNotes = useCallback(async () => {
    try {
      const data = await fetchCollectionNotes(collectionId);
      setNotes(data);
    } catch (err) {
      console.error('Failed to load notes:', err);
    } finally {
      setLoading(false);
    }
  }, [collectionId]);

  useEffect(() => {
    setSelectedNote(null);
    setEditing(false);
    setCreating(false);
    setLoading(true);
    loadNotes();
  }, [collectionId, loadNotes]);

  const handleCreate = async () => {
    try {
      const note = await createNote(collectionId, 'New Note', '');
      setNotes((prev) => [note, ...prev]);
      setSelectedNote(note);
      setEditing(true);
      setEditTitle(note.title);
      setEditContent(note.content);
      setCreating(false);
    } catch (err) {
      console.error('Failed to create note:', err);
    }
  };

  const handleSave = async () => {
    if (!selectedNote) return;
    try {
      const updated = await updateNote(selectedNote.id, editTitle, editContent);
      setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      setSelectedNote(updated);
      setEditing(false);
    } catch (err) {
      console.error('Failed to save note:', err);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this note?')) return;
    try {
      await deleteNote(id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
      if (selectedNote?.id === id) {
        setSelectedNote(null);
        setEditing(false);
      }
    } catch (err) {
      console.error('Failed to delete note:', err);
    }
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  // Note list view
  if (!selectedNote) {
    return (
      <div className="mt-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
            <DocumentTextIcon className="h-4 w-4" />
            Notes
          </h3>
          <button
            onClick={handleCreate}
            className="btn-ghost text-xs"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            New Note
          </button>
        </div>

        {loading && (
          <div className="flex justify-center py-4">
            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary-600" />
          </div>
        )}

        {!loading && notes.length === 0 && (
          <p className="text-sm text-gray-400 dark:text-gray-500 italic py-2">
            No notes yet. Create one to get started.
          </p>
        )}

        {!loading && notes.length > 0 && (
          <div className="space-y-1">
            {notes.map((note) => (
              <div
                key={note.id}
                onClick={() => setSelectedNote(note)}
                className="flex items-center justify-between p-2.5 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-pointer group transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                    {note.title}
                  </p>
                  <p className="text-xs text-gray-400 dark:text-gray-500">
                    {formatDate(note.updatedAt)}
                  </p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(note.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-red-500 rounded transition-all"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Note detail / edit view
  return (
    <div className="mt-4">
      <div className="flex items-center gap-2 mb-3">
        <button
          onClick={() => {
            setSelectedNote(null);
            setEditing(false);
          }}
          className="btn-ghost text-xs"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back
        </button>
        <div className="flex-1" />
        {!editing && (
          <button
            onClick={() => {
              setEditTitle(selectedNote.title);
              setEditContent(selectedNote.content);
              setEditing(true);
            }}
            className="btn-ghost text-xs"
          >
            <PencilSquareIcon className="h-3.5 w-3.5" />
            Edit
          </button>
        )}
      </div>

      <AnimatePresence mode="wait">
        {editing ? (
          <motion.div
            key="editor"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="space-y-3"
          >
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="input-field text-sm font-semibold"
              placeholder="Note title..."
              autoFocus
            />
            <textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              rows={12}
              className="input-field text-sm font-mono resize-y"
              placeholder="Write markdown here..."
            />
            <div className="flex items-center gap-2">
              <button onClick={handleSave} className="btn-primary text-xs">
                Save
              </button>
              <button
                onClick={() => setEditing(false)}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="viewer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <h4 className="text-base font-semibold text-gray-900 dark:text-white mb-3">
              {selectedNote.title}
            </h4>
            <div className="prose prose-sm dark:prose-invert max-w-none">
              <Markdown remarkPlugins={[remarkGfm]}>
                {selectedNote.content || '*Empty note*'}
              </Markdown>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
