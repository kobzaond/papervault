import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowTopRightOnSquareIcon,
  PencilSquareIcon,
  TrashIcon,
  EyeIcon,
  DocumentTextIcon,
  FolderPlusIcon,
  StarIcon as StarOutline,
  FlagIcon as FlagOutline,
  DocumentDuplicateIcon,
} from '@heroicons/react/24/outline';
import {
  StarIcon as StarSolid,
  FlagIcon as FlagSolid,
} from '@heroicons/react/24/solid';
import { Paper } from '../types';
import { fetchBibtex } from '../api';

const COLLECTION_COLORS = [
  'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300',
  'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300',
  'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300',
  'bg-pink-100 dark:bg-pink-900/30 text-pink-700 dark:text-pink-300',
  'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300',
  'bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300',
  'bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300',
  'bg-rose-100 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300',
];

function getCollectionColor(id: number): string {
  return COLLECTION_COLORS[id % COLLECTION_COLORS.length];
}

interface PaperCardProps {
  paper: Paper;
  isExpanded: boolean;
  onCardClick: () => void;
  onDoubleClick?: () => void;
  onSelect: (paper: Paper) => void;
  onEdit: (paper: Paper) => void;
  onDelete: (id: number) => void;
  onOpenLink: (url: string) => void;
  onAddToCollection?: (paper: Paper) => void;
  onToggleStar?: (paper: Paper) => void;
  onToggleFlag?: (paper: Paper) => void;
  onUpdateMininote?: (paper: Paper, mininote: string) => void;
}

export default function PaperCard({
  paper,
  isExpanded,
  onCardClick,
  onDoubleClick,
  onSelect,
  onEdit,
  onDelete,
  onOpenLink,
  onAddToCollection,
  onToggleStar,
  onToggleFlag,
  onUpdateMininote,
}: PaperCardProps) {
  const [editingMininote, setEditingMininote] = useState(false);
  const [mininoteValue, setMininoteValue] = useState(paper.mininote || '');
  const [bibtexCopied, setBibtexCopied] = useState(false);

  const handleCopyBibtex = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const result = await fetchBibtex(paper.id);
      await navigator.clipboard.writeText(result.bibtex);
    } catch {
      const year = new Date(paper.dateAdded).getFullYear();
      const key = `${paper.serviceName.replace(/[^a-zA-Z]/g, '').toLowerCase()}${year}`;
      const bibtex = `@article{${key},\n  title = {${paper.title}},\n  year = {${year}},\n  url = {${paper.url}}\n}`;
      try { await navigator.clipboard.writeText(bibtex); } catch { /* */ }
    }
    setBibtexCopied(true);
    setTimeout(() => setBibtexCopied(false), 2000);
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const truncateText = (text: string, maxLength: number) => {
    if (!text || text.length <= maxLength) return text || '';
    return text.slice(0, maxLength).trim() + '...';
  };

  return (
    <motion.div
      layout
      draggable
      onDragStart={(e) => {
        const evt = e as unknown as React.DragEvent;
        evt.dataTransfer.setData('application/paper-id', String(paper.id));
        evt.dataTransfer.effectAllowed = 'copy';
      }}
      className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm hover:shadow-md transition-shadow duration-300 overflow-hidden cursor-pointer"
      onClick={onCardClick}
      onDoubleClick={onDoubleClick}
    >
      <div className="p-5">
        {/* Top row: favicon, title, badge, date */}
        <div className="flex items-start gap-3">
          {/* Favicon */}
          <div className="flex-shrink-0 mt-0.5">
            {paper.faviconUrl ? (
              <img
                src={paper.faviconUrl}
                alt=""
                className="w-6 h-6 rounded"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = 'none';
                  (e.target as HTMLImageElement).nextElementSibling?.classList.remove('hidden');
                }}
              />
            ) : null}
            <DocumentTextIcon
              className={`w-6 h-6 text-gray-400 ${paper.faviconUrl ? 'hidden' : ''}`}
            />
          </div>

          {/* Title and metadata */}
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white line-clamp-2 leading-snug">
              {paper.title}
            </h3>
            {editingMininote ? (
              <input
                type="text"
                value={mininoteValue}
                onChange={(e) => setMininoteValue(e.target.value.slice(0, 50))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setEditingMininote(false);
                    onUpdateMininote?.(paper, mininoteValue.trim());
                  }
                  if (e.key === 'Escape') {
                    setEditingMininote(false);
                    setMininoteValue(paper.mininote || '');
                  }
                }}
                onBlur={() => {
                  setEditingMininote(false);
                  onUpdateMininote?.(paper, mininoteValue.trim());
                }}
                onClick={(e) => e.stopPropagation()}
                placeholder="Add short note (max 5 words)..."
                className="mt-0.5 w-full text-xs font-bold text-red-600 dark:text-red-400 bg-transparent border-b border-red-300 dark:border-red-600 focus:outline-none focus:border-red-500 placeholder-red-300 dark:placeholder-red-700"
                autoFocus
              />
            ) : paper.mininote ? (
              <p
                className="mt-0.5 text-xs font-bold text-red-600 dark:text-red-400 cursor-pointer hover:underline"
                onClick={(e) => {
                  e.stopPropagation();
                  setMininoteValue(paper.mininote || '');
                  setEditingMininote(true);
                }}
              >
                {paper.mininote}
              </p>
            ) : null}
            <div className="flex items-center gap-2 mt-1.5">
              <span className="badge">{paper.serviceName}</span>
              <span className="text-xs text-gray-400 dark:text-gray-500">
                {formatDate(paper.dateAdded)}
              </span>
              {paper.starred && (
                <StarSolid className="h-4 w-4 text-amber-400" />
              )}
              {paper.flagged && (
                <FlagSolid className="h-4 w-4 text-green-500" />
              )}
            </div>

            {/* Collection badges */}
            {paper.collections && paper.collections.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {paper.collections.map((col) => (
                  <span
                    key={col.id}
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${getCollectionColor(col.id)}`}
                  >
                    {col.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Abstract preview */}
        {paper.abstract && (
          <p className={`mt-3 text-sm text-gray-600 dark:text-gray-400 leading-relaxed ${isExpanded ? 'line-clamp-5' : 'line-clamp-2'}`}>
            {paper.abstract}
          </p>
        )}

        {/* Expanded content on hover */}
        <AnimatePresence>
          {isExpanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25, ease: 'easeInOut' }}
              className="overflow-hidden"
            >
              {/* Summary */}
              {paper.summary && (
                <div className="mt-3 p-3 bg-primary-50 dark:bg-primary-900/20 rounded-lg border border-primary-100 dark:border-primary-800/30">
                  <p className="text-xs font-medium text-primary-700 dark:text-primary-300 mb-1">
                    AI Summary
                  </p>
                  <p className="text-sm text-primary-900 dark:text-primary-100 leading-relaxed">
                    {truncateText(paper.summary, 200)}
                  </p>
                </div>
              )}

              {/* Notes preview */}
              {paper.notes && (
                <div className="mt-2">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-0.5">
                    Notes
                  </p>
                  <p className="text-sm text-gray-600 dark:text-gray-400 italic">
                    {truncateText(paper.notes, 100)}
                  </p>
                </div>
              )}

              {/* Action buttons */}
              <div className="mt-3 flex items-center gap-2 pt-3 border-t border-gray-100 dark:border-gray-700 flex-wrap">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenLink(paper.url);
                  }}
                  className="btn-ghost text-xs"
                >
                  <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
                  Open Link
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit(paper);
                  }}
                  className="btn-ghost text-xs"
                >
                  <PencilSquareIcon className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(paper);
                  }}
                  className="btn-ghost text-xs"
                >
                  <EyeIcon className="h-3.5 w-3.5" />
                  View Full
                </button>
                {onAddToCollection && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddToCollection(paper);
                    }}
                    className="btn-ghost text-xs"
                  >
                    <FolderPlusIcon className="h-3.5 w-3.5" />
                    Collection
                  </button>
                )}
                <button
                  onClick={handleCopyBibtex}
                  className="btn-ghost text-xs"
                >
                  <DocumentDuplicateIcon className="h-3.5 w-3.5" />
                  {bibtexCopied ? 'Copied!' : 'BibTeX'}
                </button>
                {onUpdateMininote && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setMininoteValue(paper.mininote || '');
                      setEditingMininote(true);
                    }}
                    className="btn-ghost text-xs text-red-500"
                  >
                    <PencilSquareIcon className="h-3.5 w-3.5" />
                    Mini note
                  </button>
                )}
                {onToggleStar && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleStar(paper);
                    }}
                    className={`btn-ghost text-xs ${paper.starred ? 'text-amber-500' : ''}`}
                  >
                    {paper.starred ? <StarSolid className="h-3.5 w-3.5" /> : <StarOutline className="h-3.5 w-3.5" />}
                    {paper.starred ? 'Unstar' : 'Star'}
                  </button>
                )}
                {onToggleFlag && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFlag(paper);
                    }}
                    className={`btn-ghost text-xs ${paper.flagged ? 'text-green-500' : ''}`}
                  >
                    {paper.flagged ? <FlagSolid className="h-3.5 w-3.5" /> : <FlagOutline className="h-3.5 w-3.5" />}
                    {paper.flagged ? 'Unflag' : 'Flag'}
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(paper.id);
                  }}
                  className="btn-ghost text-xs text-green-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
