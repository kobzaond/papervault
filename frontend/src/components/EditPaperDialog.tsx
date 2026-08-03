import { useState } from 'react';
import { motion } from 'framer-motion';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { Paper } from '../types';
import { updatePaper } from '../api';

interface EditPaperDialogProps {
  paper: Paper;
  onClose: () => void;
  onSaved: (paper: Paper) => void;
}

export default function EditPaperDialog({
  paper,
  onClose,
  onSaved,
}: EditPaperDialogProps) {
  const [url, setUrl] = useState(paper.url);
  const [title, setTitle] = useState(paper.title);
  const [serviceName, setServiceName] = useState(paper.serviceName);
  const [abstract, setAbstract] = useState(paper.abstract || '');
  const [notes, setNotes] = useState(paper.notes || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const updated = await updatePaper(paper.id, {
        url,
        title,
        serviceName,
        abstract,
        notes,
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update paper');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="modal-content max-w-lg"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            Edit Paper
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div>
            <label
              htmlFor="edit-url"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              URL
            </label>
            <input
              id="edit-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="input-field"
              required
              disabled={loading}
            />
          </div>

          <div>
            <label
              htmlFor="edit-title"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              Title
            </label>
            <input
              id="edit-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input-field"
              required
              disabled={loading}
            />
          </div>

          <div>
            <label
              htmlFor="edit-service"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              Service Name
            </label>
            <input
              id="edit-service"
              type="text"
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              className="input-field"
              required
              disabled={loading}
            />
          </div>

          <div>
            <label
              htmlFor="edit-abstract"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              Abstract
            </label>
            <textarea
              id="edit-abstract"
              value={abstract}
              onChange={(e) => setAbstract(e.target.value)}
              rows={4}
              className="input-field resize-y"
              disabled={loading}
            />
          </div>

          <div>
            <label
              htmlFor="edit-notes"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              Notes
            </label>
            <textarea
              id="edit-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="input-field resize-y"
              disabled={loading}
            />
          </div>

          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
              <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="btn-secondary text-sm"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={loading}
            className="btn-primary text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
