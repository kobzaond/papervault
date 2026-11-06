import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  XMarkIcon,
  ArrowTopRightOnSquareIcon,
  PencilSquareIcon,
  TrashIcon,
  ArrowPathIcon,
  SparklesIcon,
  StarIcon as StarOutline,
  FlagIcon as FlagOutline,
  DocumentDuplicateIcon,
  EyeIcon,
} from '@heroicons/react/24/outline';
import {
  StarIcon as StarSolid,
  FlagIcon as FlagSolid,
} from '@heroicons/react/24/solid';
import { Paper } from '../types';
import { regenerateSummary, updatePaper, fetchBibtex } from '../api';

interface PaperDetailProps {
  paper: Paper;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenLink: (url: string) => void;
  onPaperUpdated: (paper: Paper) => void;
  onViewPaper?: () => void;
}

export default function PaperDetail({
  paper,
  onClose,
  onEdit,
  onDelete,
  onOpenLink,
  onPaperUpdated,
  onViewPaper,
}: PaperDetailProps) {
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesValue, setNotesValue] = useState(paper.notes || '');
  const [savingNotes, setSavingNotes] = useState(false);

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const handleRegenerate = async () => {
    setIsRegenerating(true);
    try {
      const updated = await regenerateSummary(paper.id);
      onPaperUpdated(updated);
    } catch (err) {
      console.error('Failed to regenerate summary:', err);
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      const updated = await updatePaper(paper.id, { notes: notesValue });
      onPaperUpdated(updated);
      setEditingNotes(false);
    } catch (err) {
      console.error('Failed to save notes:', err);
    } finally {
      setSavingNotes(false);
    }
  };

  const [bibtexCopied, setBibtexCopied] = useState(false);
  const [bibtexLoading, setBibtexLoading] = useState(false);

  const handleCopyBibtex = async () => {
    setBibtexLoading(true);
    try {
      const result = await fetchBibtex(paper.id);
      await navigator.clipboard.writeText(result.bibtex);
      setBibtexCopied(true);
      setTimeout(() => setBibtexCopied(false), 2000);
    } catch {
      // Fallback: generate locally if API fails
      const date = new Date(paper.dateAdded);
      const year = date.getFullYear();
      const titleWords = (paper.title || 'untitled').split(/\s+/).slice(0, 3).join('').replace(/[^a-zA-Z]/g, '').toLowerCase();
      const citeKey = `${paper.serviceName.replace(/[^a-zA-Z]/g, '').toLowerCase() || 'web'}${year}${titleWords}`;
      const bibtex = `@article{${citeKey},\n  title  = {${paper.title || 'Untitled'}},\n  year   = {${year}},\n  url    = {${paper.url}},\n  note   = {Accessed: ${date.toISOString().slice(0, 10)}}\n}`;
      try {
        await navigator.clipboard.writeText(bibtex);
      } catch {
        const textarea = document.createElement('textarea');
        textarea.value = bibtex;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setBibtexCopied(true);
      setTimeout(() => setBibtexCopied(false), 2000);
    } finally {
      setBibtexLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, x: 50 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 50 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="modal-content max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6 py-4 flex items-start justify-between">
          <div className="flex-1 min-w-0 pr-4">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white leading-snug">
              {paper.title}
            </h2>
            <div className="flex items-center gap-3 mt-2">
              <span className="badge">{paper.serviceName}</span>
              <span className="text-sm text-gray-500 dark:text-gray-400">
                {formatDate(paper.dateAdded)}
              </span>
              {paper.gptUsed && (
                <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                  <SparklesIcon className="h-3.5 w-3.5" />
                  AI Enhanced
                </span>
              )}
              <button
                onClick={async () => {
                  const updated = await updatePaper(paper.id, { starred: !paper.starred });
                  onPaperUpdated(updated);
                }}
                className="inline-flex items-center gap-1 hover:scale-110 transition-transform"
                title={paper.starred ? 'Remove star' : 'Star this paper'}
              >
                {paper.starred ? (
                  <StarSolid className="h-5 w-5 text-amber-400" />
                ) : (
                  <StarOutline className="h-5 w-5 text-gray-400 hover:text-amber-400" />
                )}
              </button>
              <button
                onClick={async () => {
                  const updated = await updatePaper(paper.id, { flagged: !paper.flagged });
                  onPaperUpdated(updated);
                }}
                className="inline-flex items-center gap-1 hover:scale-110 transition-transform"
                title={paper.flagged ? 'Remove flag' : 'Flag this paper'}
              >
                {paper.flagged ? (
                  <FlagSolid className="h-5 w-5 text-green-500" />
                ) : (
                  <FlagOutline className="h-5 w-5 text-gray-400 hover:text-green-500" />
                )}
              </button>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="px-6 py-5 space-y-6">
          {/* URL */}
          <div>
            <button
              onClick={() => onOpenLink(paper.url)}
              className="inline-flex items-center gap-1.5 text-sm text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 hover:underline transition-colors"
            >
              <ArrowTopRightOnSquareIcon className="h-4 w-4" />
              {paper.url}
            </button>
          </div>

          {/* Abstract */}
          {paper.abstract && (
            <div>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                Abstract
              </h3>
              <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed whitespace-pre-wrap">
                {paper.abstract}
              </p>
            </div>
          )}

          {/* AI Summary */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                AI Summary
              </h3>
              <button
                onClick={handleRegenerate}
                disabled={isRegenerating}
                className="btn-ghost text-xs"
              >
                <ArrowPathIcon
                  className={`h-3.5 w-3.5 ${isRegenerating ? 'animate-spin' : ''}`}
                />
                {isRegenerating ? 'Generating...' : 'Regenerate'}
              </button>
            </div>
            {paper.summary ? (
              <div className="p-4 bg-gradient-to-br from-primary-50 to-blue-50 dark:from-primary-900/20 dark:to-blue-900/20 rounded-lg border border-primary-100 dark:border-primary-800/30">
                <p className="text-sm text-gray-800 dark:text-gray-200 leading-relaxed whitespace-pre-wrap">
                  {paper.summary}
                </p>
              </div>
            ) : (
              <p className="text-sm text-gray-400 dark:text-gray-500 italic">
                No AI summary available. Click "Regenerate" to generate one.
              </p>
            )}
          </div>

          {/* Notes */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                Notes
              </h3>
              {!editingNotes && (
                <button
                  onClick={() => setEditingNotes(true)}
                  className="btn-ghost text-xs"
                >
                  <PencilSquareIcon className="h-3.5 w-3.5" />
                  Edit
                </button>
              )}
            </div>
            {editingNotes ? (
              <div className="space-y-2">
                <textarea
                  value={notesValue}
                  onChange={(e) => setNotesValue(e.target.value)}
                  rows={4}
                  className="input-field resize-y"
                  placeholder="Add your notes here..."
                  autoFocus
                />
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleSaveNotes}
                    disabled={savingNotes}
                    className="btn-primary text-xs"
                  >
                    {savingNotes ? 'Saving...' : 'Save Notes'}
                  </button>
                  <button
                    onClick={() => {
                      setEditingNotes(false);
                      setNotesValue(paper.notes || '');
                    }}
                    className="btn-secondary text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : paper.notes ? (
              <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed whitespace-pre-wrap bg-gray-50 dark:bg-gray-700/50 rounded-lg p-3">
                {paper.notes}
              </p>
            ) : (
              <p className="text-sm text-gray-400 dark:text-gray-500 italic">
                No notes yet. Click "Edit" to add some.
              </p>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="border-t border-gray-200 dark:border-gray-700 px-6 py-4 flex items-center gap-3">
          <button onClick={() => onOpenLink(paper.url)} className="btn-secondary text-sm">
            <ArrowTopRightOnSquareIcon className="h-4 w-4" />
            Open Link
          </button>
          {onViewPaper && (
            <button onClick={onViewPaper} className="btn-secondary text-sm">
              <EyeIcon className="h-4 w-4" />
              View
            </button>
          )}
          <button onClick={onEdit} className="btn-secondary text-sm">
            <PencilSquareIcon className="h-4 w-4" />
            Edit
          </button>
          <button onClick={handleCopyBibtex} disabled={bibtexLoading} className="btn-secondary text-sm">
            <DocumentDuplicateIcon className="h-4 w-4" />
            {bibtexLoading ? 'Fetching...' : bibtexCopied ? 'Copied!' : 'BibTeX'}
          </button>
          <div className="flex-1" />
          <button onClick={onDelete} className="btn-danger text-sm">
            <TrashIcon className="h-4 w-4" />
            Delete
          </button>
        </div>
      </motion.div>
    </div>
  );
}
