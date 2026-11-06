import { useState } from 'react';
import { motion } from 'framer-motion';
import { XMarkIcon, LinkIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { addPaper, addPaperToCollection } from '../api';

interface AddPaperDialogProps {
  defaultUseGpt: boolean;
  collectionId?: number | null;
  workspaceId?: number | null;
  onClose: () => void;
  onAdded: () => void;
}

export default function AddPaperDialog({
  defaultUseGpt,
  collectionId,
  workspaceId,
  onClose,
  onAdded,
}: AddPaperDialogProps) {
  const [url, setUrl] = useState('');
  const [useGpt, setUseGpt] = useState(defaultUseGpt);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    setLoading(true);
    setError(null);

    try {
      const paper = await addPaper(url.trim(), useGpt, workspaceId);
      if (collectionId) {
        await addPaperToCollection(collectionId, paper.id);
      }
      onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add paper');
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
        className="modal-content max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            Add Paper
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
          {/* URL Input */}
          <div>
            <label
              htmlFor="paper-url"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              Paper URL
            </label>
            <div className="relative">
              <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                id="paper-url"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://arxiv.org/abs/..."
                className="input-field pl-9"
                required
                disabled={loading}
                autoFocus
              />
            </div>
          </div>

          {/* GPT Toggle */}
          <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
            <input
              id="use-gpt"
              type="checkbox"
              checked={useGpt}
              onChange={(e) => setUseGpt(e.target.checked)}
              disabled={loading}
              className="w-4 h-4 text-primary-600 border-gray-300 dark:border-gray-600 rounded focus:ring-primary-500"
            />
            <label
              htmlFor="use-gpt"
              className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer"
            >
              <SparklesIcon className="h-4 w-4 text-amber-500" />
              Generate AI summary
            </label>
          </div>

          {/* Error */}
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
              <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            </div>
          )}

          {/* Loading state */}
          {loading && (
            <div className="flex items-center gap-3 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary-600" />
              <p className="text-sm text-blue-700 dark:text-blue-300">
                Processing paper... This may take a moment.
              </p>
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
            disabled={loading || !url.trim()}
            className="btn-primary text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Adding...' : 'Add Paper'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
