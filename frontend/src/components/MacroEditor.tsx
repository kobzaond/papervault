import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  XMarkIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
  PencilIcon,
  FolderPlusIcon,
} from '@heroicons/react/24/outline';
import { PaperMacro, Collection } from '../types';
import { fetchMacros, createMacro, updateMacro, deleteMacro, runMacro, fetchCollections, addPaperToCollection } from '../api';

interface MacroEditorProps {
  onClose: () => void;
  onDataChanged: () => void;
  onSelectPaper?: (id: number) => void;
}

const EXAMPLE_MACROS = [
  { name: 'Count by service', code: '(by-service)' },
  { name: 'Flagged papers', code: '(papers :flagged t)' },
  { name: 'Recent (7 days)', code: '(recent 7)' },
  { name: 'No AI summary', code: '(no-summary)' },
  { name: 'Flag all in collection 3', code: '(bulk-flag! (mapcar (lambda (p) (cdr (assoc :id p))) (collection-papers 3)))' },
];

export default function MacroEditor({ onClose, onDataChanged, onSelectPaper }: MacroEditorProps) {
  const [macros, setMacros] = useState<PaperMacro[]>([]);
  const [code, setCode] = useState('');
  const [output, setOutput] = useState<string | null>(null);
  const [outputError, setOutputError] = useState(false);
  const [outputPaperIds, setOutputPaperIds] = useState<number[]>([]);
  const [running, setRunning] = useState(false);
  const [editingMacro, setEditingMacro] = useState<PaperMacro | null>(null);
  const [saveName, setSaveName] = useState('');
  const [saveDesc, setSaveDesc] = useState('');
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [showMoveMenu, setShowMoveMenu] = useState(false);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    loadMacros();
  }, []);

  const loadMacros = async () => {
    try {
      const data = await fetchMacros();
      setMacros(data);
    } catch {
      // API not ready
    }
  };

  const handleRun = async () => {
    if (!code.trim()) return;
    setRunning(true);
    setOutput(null);
    setOutputError(false);
    setOutputPaperIds([]);
    setShowMoveMenu(false);
    try {
      const result = await runMacro(code.trim());
      if (result.success) {
        setOutput(result.result || 'nil');
        setOutputError(false);
        if (result.paperIds && result.paperIds.length > 0) {
          setOutputPaperIds(result.paperIds);
        }
        onDataChanged();
      } else {
        setOutput(result.error || 'Unknown error');
        setOutputError(true);
      }
    } catch (err) {
      setOutput(err instanceof Error ? err.message : 'Failed to run macro');
      setOutputError(true);
    } finally {
      setRunning(false);
    }
  };

  const handleMoveAll = async (collectionId: number) => {
    setMoving(true);
    try {
      for (const paperId of outputPaperIds) {
        await addPaperToCollection(collectionId, paperId);
      }
      setShowMoveMenu(false);
      onDataChanged();
    } catch (err) {
      console.error('Failed to move papers:', err);
    } finally {
      setMoving(false);
    }
  };

  const loadCollections = async () => {
    try {
      const cols = await fetchCollections();
      setCollections(cols);
    } catch {
      // ignore
    }
  };

  const handleSave = async () => {
    if (!saveName.trim() || !code.trim()) return;
    try {
      if (editingMacro) {
        await updateMacro(editingMacro.id, saveName.trim(), saveDesc.trim(), code.trim());
      } else {
        await createMacro(saveName.trim(), saveDesc.trim(), code.trim());
      }
      setShowSaveForm(false);
      setSaveName('');
      setSaveDesc('');
      setEditingMacro(null);
      loadMacros();
    } catch (err) {
      console.error('Failed to save macro:', err);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this macro?')) return;
    try {
      await deleteMacro(id);
      loadMacros();
    } catch (err) {
      console.error('Failed to delete macro:', err);
    }
  };

  const handleLoadMacro = (m: PaperMacro) => {
    setCode(m.code);
    setEditingMacro(m);
    setSaveName(m.name);
    setSaveDesc(m.description);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="modal-content max-w-3xl max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              Macro Editor
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Common Lisp expressions with access to your paper library
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Code editor */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
              Code
            </label>
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              rows={6}
              className="w-full px-3 py-2 font-mono text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-y"
              placeholder="(papers :flagged t)"
              spellCheck={false}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  handleRun();
                }
              }}
            />
            <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
              Ctrl+Enter to run
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleRun}
              disabled={running || !code.trim()}
              className="btn-primary text-sm disabled:opacity-50"
            >
              <PlayIcon className="h-4 w-4" />
              {running ? 'Running...' : 'Run'}
            </button>
            <button
              onClick={() => { setShowSaveForm(true); if (!editingMacro) { setSaveName(''); setSaveDesc(''); } }}
              disabled={!code.trim()}
              className="btn-secondary text-sm disabled:opacity-50"
            >
              {editingMacro ? 'Update' : 'Save'}
            </button>
            {editingMacro && (
              <button
                onClick={() => { setEditingMacro(null); setSaveName(''); setSaveDesc(''); }}
                className="text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
              >
                (editing: {editingMacro.name} — click to clear)
              </button>
            )}
          </div>

          {/* Save form */}
          {showSaveForm && (
            <div className="p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600 space-y-2">
              <input
                type="text"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder="Macro name"
                className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-500 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500"
                autoFocus
                onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); }}
              />
              <input
                type="text"
                value={saveDesc}
                onChange={(e) => setSaveDesc(e.target.value)}
                placeholder="Description (optional)"
                className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-500 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
              <div className="flex gap-2">
                <button onClick={handleSave} disabled={!saveName.trim()} className="btn-primary text-xs disabled:opacity-50">Save</button>
                <button onClick={() => setShowSaveForm(false)} className="btn-secondary text-xs">Cancel</button>
              </div>
            </div>
          )}

          {/* Output */}
          {output !== null && (
            <div className={`p-3 rounded-lg border text-sm ${
              outputError
                ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                : 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-800 dark:text-green-200'
            }`}>
              {outputPaperIds.length > 0 ? (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium">{outputPaperIds.length} paper{outputPaperIds.length !== 1 ? 's' : ''}</span>
                    <div className="relative">
                      <button
                        onClick={() => { setShowMoveMenu(!showMoveMenu); if (!showMoveMenu) loadCollections(); }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 rounded hover:bg-primary-200 dark:hover:bg-primary-800/40 transition-colors"
                      >
                        <FolderPlusIcon className="h-3.5 w-3.5" />
                        {moving ? 'Moving...' : 'Move all to collection'}
                      </button>
                      {showMoveMenu && (
                        <div className="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-lg shadow-lg z-50 max-h-48 overflow-y-auto">
                          {collections.length === 0 ? (
                            <p className="px-3 py-2 text-xs text-gray-500">No collections</p>
                          ) : (
                            collections.map((col) => (
                              <button
                                key={col.id}
                                onClick={() => handleMoveAll(col.id)}
                                disabled={moving}
                                className="w-full text-left px-3 py-1.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-50"
                              >
                                {col.name}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="space-y-0.5 max-h-60 overflow-y-auto">
                    {output.split('\n').filter(line => line.trim()).map((line, i) => {
                      const match = line.match(/\[(\d+)\]\s+(.+)/);
                      if (match) {
                        const paperId = parseInt(match[1]);
                        const title = match[2];
                        return (
                          <button
                            key={i}
                            onClick={() => onSelectPaper?.(paperId)}
                            className="block w-full text-left px-2 py-1 text-sm rounded hover:bg-green-100 dark:hover:bg-green-800/30 transition-colors truncate"
                          >
                            <span className="text-green-600 dark:text-green-400 font-mono">[{paperId}]</span>{' '}
                            <span className="text-gray-800 dark:text-gray-200">{title}</span>
                          </button>
                        );
                      }
                      return <p key={i} className="text-sm font-mono px-2">{line}</p>;
                    })}
                  </div>
                </div>
              ) : (
                <pre className="font-mono whitespace-pre-wrap">{output}</pre>
              )}
            </div>
          )}

          {/* Saved macros */}
          {macros.length > 0 && (
            <div>
              <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Saved Macros</h3>
              <div className="space-y-1">
                {macros.map((m) => (
                  <div key={m.id} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-700/50 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
                    <button
                      onClick={() => handleLoadMacro(m)}
                      className="flex-1 text-left min-w-0"
                    >
                      <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate block">{m.name}</span>
                      {m.description && <span className="text-xs text-gray-500 dark:text-gray-400 truncate block">{m.description}</span>}
                    </button>
                    <button
                      onClick={() => { setCode(m.code); handleRun(); }}
                      className="p-1 text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 rounded"
                      title="Run"
                    >
                      <PlayIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleLoadMacro(m)}
                      className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded"
                      title="Edit"
                    >
                      <PencilIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(m.id)}
                      className="p-1 text-red-400 hover:text-red-600 rounded"
                      title="Delete"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Examples */}
          <div>
            <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Examples</h3>
            <div className="space-y-1">
              {EXAMPLE_MACROS.map((ex) => (
                <button
                  key={ex.name}
                  onClick={() => setCode(ex.code)}
                  className="w-full flex items-center gap-3 px-3 py-1.5 rounded text-left hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                >
                  <span className="text-xs text-gray-500 dark:text-gray-400 w-32 flex-shrink-0">{ex.name}</span>
                  <code className="text-xs font-mono text-gray-700 dark:text-gray-300 truncate">{ex.code}</code>
                </button>
              ))}
            </div>
          </div>

          {/* API reference */}
          <div>
            <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Available Functions</h3>
            <div className="text-xs font-mono text-gray-600 dark:text-gray-400 space-y-0.5 bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
              <p><span className="text-primary-600 dark:text-primary-400">(papers</span> :search "..." :flagged t :starred t :service "..." :collection id<span className="text-primary-600 dark:text-primary-400">)</span></p>
              <p><span className="text-primary-600 dark:text-primary-400">(paper</span> id<span className="text-primary-600 dark:text-primary-400">)</span> — get single paper</p>
              <p><span className="text-primary-600 dark:text-primary-400">(field</span> paper :title<span className="text-primary-600 dark:text-primary-400">)</span> — get field (:title :url :abstract :summary :notes :service-name :mininote)</p>
              <p><span className="text-primary-600 dark:text-primary-400">(flag!</span> id<span className="text-primary-600 dark:text-primary-400">)</span> / <span className="text-primary-600 dark:text-primary-400">(star!</span> id<span className="text-primary-600 dark:text-primary-400">)</span> — toggle flag/star</p>
              <p><span className="text-primary-600 dark:text-primary-400">(mininote!</span> id "text"<span className="text-primary-600 dark:text-primary-400">)</span> — set mininote</p>
              <p><span className="text-primary-600 dark:text-primary-400">(move!</span> paper-id collection-id<span className="text-primary-600 dark:text-primary-400">)</span> — add to collection</p>
              <p><span className="text-primary-600 dark:text-primary-400">(remove-from!</span> paper-id collection-id<span className="text-primary-600 dark:text-primary-400">)</span></p>
              <p><span className="text-primary-600 dark:text-primary-400">(collections)</span> — list all</p>
              <p><span className="text-primary-600 dark:text-primary-400">(collection-papers</span> id<span className="text-primary-600 dark:text-primary-400">)</span></p>
              <p><span className="text-primary-600 dark:text-primary-400">(count-papers</span> :search "..." :flagged t<span className="text-primary-600 dark:text-primary-400">)</span></p>
              <p><span className="text-primary-600 dark:text-primary-400">(recent</span> days<span className="text-primary-600 dark:text-primary-400">)</span> — papers from last N days</p>
              <p><span className="text-primary-600 dark:text-primary-400">(no-summary)</span> — papers without AI summary</p>
              <p><span className="text-primary-600 dark:text-primary-400">(by-service)</span> — count by source</p>
              <p><span className="text-primary-600 dark:text-primary-400">(bulk-flag!</span> list-of-ids<span className="text-primary-600 dark:text-primary-400">)</span> / <span className="text-primary-600 dark:text-primary-400">(bulk-move!</span> list-of-ids collection-id<span className="text-primary-600 dark:text-primary-400">)</span></p>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
