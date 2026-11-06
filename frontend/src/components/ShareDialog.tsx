import { useState, useEffect } from 'react';
import {
  XMarkIcon,
  ClipboardDocumentIcon,
  TrashIcon,
  LinkIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/outline';
import { ShareToken, Paper } from '../types';
import {
  fetchCollectionShares,
  createCollectionShare,
  deleteShare,
  updateShareRemote,
  fetchCollectionPapers,
} from '../api';

const SHARE_SERVER_URL = 'http://35.157.102.90:3078';
const SHARE_ADMIN_SECRET = localStorage.getItem('papervault-share-secret') || '';

interface ShareDialogProps {
  collectionId: number;
  collectionName: string;
  collectionDescription?: string;
  onClose: () => void;
}

export default function ShareDialog({ collectionId, collectionName, collectionDescription, onClose }: ShareDialogProps) {
  const [shares, setShares] = useState<ShareToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [pushing, setPushing] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adminSecret, setAdminSecret] = useState(SHARE_ADMIN_SECRET);
  const [showSecretInput, setShowSecretInput] = useState(!SHARE_ADMIN_SECRET);

  useEffect(() => {
    loadShares();
  }, [collectionId]);

  const loadShares = async () => {
    try {
      const data = await fetchCollectionShares(collectionId);
      setShares(data || []);
    } catch { /* ignore */ }
    setLoading(false);
  };

  const saveSecret = (secret: string) => {
    setAdminSecret(secret);
    localStorage.setItem('papervault-share-secret', secret);
    setShowSecretInput(false);
  };

  const pushToRemote = async (papers: Paper[], existingToken?: string) => {
    const resp = await fetch(`${SHARE_SERVER_URL}/api/share`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Secret': adminSecret,
      },
      body: JSON.stringify({
        name: collectionName,
        description: collectionDescription || '',
        label,
        papers: papers.map(p => ({
          id: p.id,
          title: p.title,
          url: p.url,
          pdfUrl: (p as any).pdfUrl || '',
          abstract: p.abstract,
          authors: (p as any).authors || '',
          serviceName: p.serviceName,
          bibtex: (p as any).bibtex || '',
          notes: p.notes,
          starred: p.starred,
          flagged: p.flagged,
          mininote: p.mininote,
        })),
        sourceCollectionId: collectionId,
        existingToken,
      }),
    });

    if (!resp.ok) {
      const err = await resp.text();
      throw new Error(err);
    }
    return resp.json() as Promise<{ token: string; url: string; expiresAt: string }>;
  };

  const handleCreate = async () => {
    if (!adminSecret) {
      setShowSecretInput(true);
      return;
    }
    setError(null);
    setPushing(true);
    try {
      const papers = await fetchCollectionPapers(collectionId, {});
      const remote = await pushToRemote(papers);
      const localToken = await createCollectionShare(collectionId, label || 'Shared link');
      await updateShareRemote(localToken.id, remote.url, remote.expiresAt);
      localToken.remoteUrl = remote.url;
      localToken.expiresAt = remote.expiresAt;
      setShares(prev => [localToken, ...prev]);
      setLabel('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to push to share server');
    }
    setPushing(false);
  };

  const handleSync = async (share: ShareToken) => {
    if (!adminSecret) { setShowSecretInput(true); return; }
    setError(null);
    setSyncing(share.token);
    try {
      const papers = await fetchCollectionPapers(collectionId, {});
      const resp = await fetch(`${SHARE_SERVER_URL}/api/share/${share.token}/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Secret': adminSecret,
        },
        body: JSON.stringify({
          name: collectionName,
          description: collectionDescription || '',
          papers: papers.map(p => ({
            id: p.id,
            title: p.title,
            url: p.url,
            pdfUrl: (p as any).pdfUrl || '',
            abstract: p.abstract,
            authors: (p as any).authors || '',
            serviceName: p.serviceName,
            bibtex: (p as any).bibtex || '',
            notes: p.notes,
            starred: p.starred,
            flagged: p.flagged,
            mininote: p.mininote,
          })),
        }),
      });
      if (!resp.ok) throw new Error('Sync failed');
      const data = await resp.json();
      await updateShareRemote(share.id, share.remoteUrl || `${SHARE_SERVER_URL}/#/shared/${share.token}`, data.expiresAt);
      setShares(prev => prev.map(s => s.id === share.id ? { ...s, expiresAt: data.expiresAt } : s));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed');
    }
    setSyncing(null);
  };

  const handleDelete = async (share: ShareToken) => {
    try {
      await deleteShare(share.id);
      if (adminSecret && share.token) {
        await fetch(`${SHARE_SERVER_URL}/api/share/${share.token}`, {
          method: 'DELETE',
          headers: { 'X-Admin-Secret': adminSecret },
        }).catch(() => {});
      }
      setShares(prev => prev.filter(s => s.id !== share.id));
    } catch { /* ignore */ }
  };

  const handleCopy = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopied(url);
    setTimeout(() => setCopied(null), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-lg overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-2">
            <LinkIcon className="h-4 w-4 text-primary-600" />
            <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">
              Share &ldquo;{collectionName}&rdquo;
            </h3>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700">
            <XMarkIcon className="h-4 w-4 text-gray-500" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          {showSecretInput && (
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
              <p className="text-xs text-amber-700 dark:text-amber-300 mb-2">
                Enter the share server admin secret (check server logs on first deploy):
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  placeholder="Admin secret"
                  className="flex-1 px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-primary-500"
                  onKeyDown={e => { if (e.key === 'Enter') saveSecret((e.target as HTMLInputElement).value); }}
                />
                <button
                  onClick={() => {
                    const input = document.querySelector('input[type="password"]') as HTMLInputElement;
                    if (input?.value) saveSecret(input.value);
                  }}
                  className="px-3 py-1.5 text-sm font-medium bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors"
                >
                  Save
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-2">
              <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={label}
              onChange={e => setLabel(e.target.value)}
              placeholder="Label (optional)"
              className="flex-1 px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-primary-500"
              onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
            />
            <button
              onClick={handleCreate}
              disabled={pushing}
              className="px-3 py-1.5 text-sm font-medium bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 transition-colors"
            >
              {pushing ? 'Publishing...' : 'Share to Web'}
            </button>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {loading && <p className="text-xs text-gray-400 text-center py-4">Loading...</p>}
            {!loading && shares.length === 0 && (
              <p className="text-xs text-gray-400 text-center py-4">No share links yet</p>
            )}
            {shares.map(share => {
              const url = share.remoteUrl || `${SHARE_SERVER_URL}/#/shared/${share.token}`;
              const expired = share.expiresAt && new Date(share.expiresAt) < new Date();
              return (
                <div
                  key={share.id}
                  className={`flex items-center gap-2 px-3 py-2 bg-gray-50 dark:bg-gray-900 rounded-lg border ${expired ? 'border-red-200 dark:border-red-800' : 'border-gray-200 dark:border-gray-700'}`}
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-gray-700 dark:text-gray-300 truncate">
                      {share.label || 'Untitled link'}
                      {expired && <span className="ml-1 text-red-500">(expired)</span>}
                    </p>
                    <p className="text-[10px] text-gray-400 truncate font-mono">{url}</p>
                    <p className="text-[10px] text-gray-400">
                      Created {new Date(share.createdAt).toLocaleDateString()}
                      {share.expiresAt && ` · Expires ${new Date(share.expiresAt).toLocaleDateString()}`}
                    </p>
                  </div>
                  <button
                    onClick={() => handleSync(share)}
                    disabled={syncing === share.token}
                    className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                    title="Re-sync (push latest papers, extend 30 days)"
                  >
                    <ArrowPathIcon className={`h-4 w-4 text-gray-500 ${syncing === share.token ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    onClick={() => handleCopy(url)}
                    className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                    title="Copy link"
                  >
                    <ClipboardDocumentIcon className={`h-4 w-4 ${copied === url ? 'text-green-500' : 'text-gray-500'}`} />
                  </button>
                  <button
                    onClick={() => handleDelete(share)}
                    className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors"
                    title="Revoke & delete"
                  >
                    <TrashIcon className="h-4 w-4 text-gray-400 hover:text-red-500" />
                  </button>
                </div>
              );
            })}
          </div>

          <p className="text-[10px] text-gray-400">
            Shared collections are hosted on the remote server for 30 days. Re-sync to update papers and extend the expiration.
          </p>
        </div>
      </div>
    </div>
  );
}
