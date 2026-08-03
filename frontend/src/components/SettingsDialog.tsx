import { useState } from 'react';
import { motion } from 'framer-motion';
import { XMarkIcon, KeyIcon, CpuChipIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { Settings } from '../types';
import { saveSettings } from '../api';

interface SettingsDialogProps {
  settings: Settings | null;
  onClose: () => void;
  onSaved: (settings: Settings) => void;
}

export default function SettingsDialog({
  settings,
  onClose,
  onSaved,
}: SettingsDialogProps) {
  const [apiKey, setApiKey] = useState(settings?.openaiApiKey || '');
  const [gptModel, setGptModel] = useState(settings?.gptModel || 'gpt-4');
  const [useGpt, setUseGpt] = useState(settings?.useGpt ?? false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(false);

    try {
      const updated = await saveSettings({
        openaiApiKey: apiKey,
        gptModel,
        useGpt,
      });
      setSuccess(true);
      setTimeout(() => onSaved(updated), 500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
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
            Settings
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
          {/* API Key */}
          <div>
            <label
              htmlFor="settings-api-key"
              className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              <KeyIcon className="h-4 w-4" />
              OpenAI API Key
            </label>
            <input
              id="settings-api-key"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-..."
              className="input-field font-mono text-sm"
              disabled={loading}
            />
          </div>

          {/* Model */}
          <div>
            <label
              htmlFor="settings-model"
              className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              <CpuChipIcon className="h-4 w-4" />
              GPT Model
            </label>
            <input
              id="settings-model"
              type="text"
              value={gptModel}
              onChange={(e) => setGptModel(e.target.value)}
              placeholder="gpt-4"
              className="input-field"
              disabled={loading}
            />
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              e.g., gpt-4, gpt-4-turbo, gpt-3.5-turbo
            </p>
          </div>

          {/* Default GPT usage */}
          <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
            <input
              id="settings-use-gpt"
              type="checkbox"
              checked={useGpt}
              onChange={(e) => setUseGpt(e.target.checked)}
              disabled={loading}
              className="w-4 h-4 text-primary-600 border-gray-300 dark:border-gray-600 rounded focus:ring-primary-500"
            />
            <label
              htmlFor="settings-use-gpt"
              className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer"
            >
              <SparklesIcon className="h-4 w-4 text-amber-500" />
              Generate AI summary by default when adding papers
            </label>
          </div>

          {/* Error */}
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
              <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            </div>
          )}

          {/* Success */}
          {success && (
            <div className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg">
              <p className="text-sm text-green-700 dark:text-green-300">
                Settings saved successfully!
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
            disabled={loading}
            className="btn-primary text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
