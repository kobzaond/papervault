import { useState, useEffect, useRef, useCallback } from 'react';
import {
  XMarkIcon,
  ArrowTopRightOnSquareIcon,
  PlusIcon,
  TrashIcon,
  ChatBubbleLeftIcon,
  MagnifyingGlassPlusIcon,
  MagnifyingGlassMinusIcon,
} from '@heroicons/react/24/outline';
import { Paper } from '../types';
import * as pdfjsLib from 'pdfjs-dist';
import { TextLayer, AnnotationLayer } from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

const BASE_URL = 'http://localhost:8089';

interface PdfAnnotation {
  id: number;
  paperId: number;
  page: number;
  content: string;
  highlightText: string;
  positionX: number;
  positionY: number;
  color: string;
  createdAt: string;
}

interface PaperViewerProps {
  paper: Paper;
  onClose: () => void;
  onOpenExternal: (url: string) => void;
}

function getPdfUrl(url: string): string | null {
  // arXiv
  const arxivMatch = url.match(/arxiv\.org\/abs\/([^\s?#]+)/);
  if (arxivMatch) return `https://arxiv.org/pdf/${arxivMatch[1]}`;
  if (url.match(/arxiv\.org\/pdf\//)) return url;

  // ACL Anthology
  const aclMatch = url.match(/aclanthology\.org\/([^\s?#/]+)/);
  if (aclMatch) return `https://aclanthology.org/${aclMatch[1]}.pdf`;

  // OpenReview
  const orMatch = url.match(/openreview\.net\/forum\?id=([^\s&#]+)/);
  if (orMatch) return `https://openreview.net/pdf?id=${orMatch[1]}`;
  const orPdfMatch = url.match(/openreview\.net\/pdf\?id=/);
  if (orPdfMatch) return url;

  // Semantic Scholar
  const s2Match = url.match(/semanticscholar\.org\/paper\/[^/]*\/([a-f0-9]+)/);
  if (s2Match) return `https://pdfs.semanticscholar.org/${s2Match[1].slice(0,4)}/${s2Match[1]}.pdf`;

  // PMLR (proceedings.mlr.press) — ICML, AISTATS, COLT, etc.
  const pmlrMatch = url.match(/proceedings\.mlr\.press\/(v\d+)\/([^/]+?)(?:\.html)?$/);
  if (pmlrMatch) return `https://proceedings.mlr.press/${pmlrMatch[1]}/${pmlrMatch[2]}/${pmlrMatch[2]}.pdf`;

  // NeurIPS (papers.nips.cc / papers.neurips.cc)
  const neuripsMatch = url.match(/papers\.(?:nips|neurips)\.cc\/paper(?:_files)?\/(\d+)\/(?:hash|file)\/([a-f0-9]+)/);
  if (neuripsMatch) return `https://papers.neurips.cc/paper_files/${neuripsMatch[1]}/file/${neuripsMatch[2]}-Paper.pdf`;
  const neuripsAbsMatch = url.match(/papers\.(?:nips|neurips)\.cc\/paper\/(\d+)\/([^/]+)/);
  if (neuripsAbsMatch) return url.replace(/\/paper\//, '/paper_files/').replace(/\/?$/, '.pdf');

  // IEEE Xplore
  const ieeeMatch = url.match(/ieeexplore\.ieee\.org\/document\/(\d+)/);
  if (ieeeMatch) return `https://ieeexplore.ieee.org/stamp/stamp.jsp?arnumber=${ieeeMatch[1]}`;

  // ResearchGate
  const rgMatch = url.match(/researchgate\.net\/publication\/(\d+)/);
  if (rgMatch) return `https://www.researchgate.net/publication/${rgMatch[1]}/fulltext/download`;

  // ACM Digital Library
  const acmMatch = url.match(/dl\.acm\.org\/doi\/(10\.\d+\/\d+)/);
  if (acmMatch) return `https://dl.acm.org/doi/pdf/${acmMatch[1]}`;

  // Springer
  const springerMatch = url.match(/link\.springer\.com\/(?:article|chapter)\/(10\.\d+\/[^\s?#]+)/);
  if (springerMatch) return `https://link.springer.com/content/pdf/${springerMatch[1]}.pdf`;

  // AAAI
  const aaaiMatch = url.match(/ojs\.aaai\.org\/index\.php\/AAAI\/article\/view\/(\d+)/);
  if (aaaiMatch) return `https://ojs.aaai.org/index.php/AAAI/article/view/${aaaiMatch[1]}/${aaaiMatch[1]}`;

  // JMLR
  const jmlrMatch = url.match(/jmlr\.org\/papers\/(v\d+)\/([^/]+?)(?:\.html)?$/);
  if (jmlrMatch) return `https://jmlr.org/papers/${jmlrMatch[1]}/${jmlrMatch[2]}/${jmlrMatch[2]}.pdf`;

  // Direct PDF URL
  if (url.match(/\.pdf(\?.*)?$/i)) return url;

  return null;
}

const NOTE_COLORS = ['yellow', 'blue', 'green', 'pink', 'purple'];
const COLOR_BG: Record<string, string> = {
  yellow: 'rgba(254, 240, 138, 0.4)',
  blue: 'rgba(191, 219, 254, 0.4)',
  green: 'rgba(187, 247, 208, 0.4)',
  pink: 'rgba(251, 207, 232, 0.4)',
  purple: 'rgba(233, 213, 255, 0.4)',
};
const COLOR_CLASSES: Record<string, string> = {
  yellow: 'bg-yellow-100 dark:bg-yellow-900/30 border-yellow-300 dark:border-yellow-700',
  blue: 'bg-blue-100 dark:bg-blue-900/30 border-blue-300 dark:border-blue-700',
  green: 'bg-green-100 dark:bg-green-900/30 border-green-300 dark:border-green-700',
  pink: 'bg-pink-100 dark:bg-pink-900/30 border-pink-300 dark:border-pink-700',
  purple: 'bg-purple-100 dark:bg-purple-900/30 border-purple-300 dark:border-purple-700',
};

export default function PaperViewer({ paper, onClose, onOpenExternal }: PaperViewerProps) {
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [showNotes, setShowNotes] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.5);
  const [newNoteText, setNewNoteText] = useState('');
  const [newNoteColor, setNewNoteColor] = useState('yellow');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedText, setSelectedText] = useState('');
  const [selectionPos, setSelectionPos] = useState<{ x: number; y: number } | null>(null);
  const [selectionPage, setSelectionPage] = useState(1);
  const [showCommentInput, setShowCommentInput] = useState(false);
  const [commentText, setCommentText] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const pageRefsMap = useRef<Map<number, HTMLDivElement>>(new Map());
  const renderingRef = useRef(false);

  const pdfUrl = getPdfUrl(paper.url);

  // Load annotations
  useEffect(() => {
    if (pdfUrl) {
      fetch(`${BASE_URL}/api/papers/${paper.id}/annotations`)
        .then(r => r.ok ? r.json() : [])
        .then(data => setAnnotations(data || []))
        .catch(() => {});
    }
  }, [paper.id, pdfUrl]);

  // Load and render PDF
  useEffect(() => {
    if (!pdfUrl) return;
    let cancelled = false;

    async function loadPdf() {
      try {
        setLoading(true);
        setError(null);
        const doc = await pdfjsLib.getDocument({ url: pdfUrl! }).promise;
        if (cancelled) return;
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load PDF');
        setLoading(false);
      }
    }

    loadPdf();
    return () => { cancelled = true; };
  }, [pdfUrl]);

  // Render visible pages when doc loads or scale changes
  useEffect(() => {
    if (!pdfDocRef.current || numPages === 0) return;
    renderAllPages();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [numPages, scale]);

  const renderAllPages = useCallback(async () => {
    const doc = pdfDocRef.current;
    if (!doc || renderingRef.current) return;
    renderingRef.current = true;

    for (let i = 1; i <= doc.numPages; i++) {
      const pageDiv = pageRefsMap.current.get(i);
      if (!pageDiv) continue;

      // Clear previous render
      pageDiv.innerHTML = '';

      try {
        const page = await doc.getPage(i);
        const viewport = page.getViewport({ scale });

        // Canvas for the PDF render
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.style.display = 'block';
        pageDiv.appendChild(canvas);

        await page.render({ canvas, viewport }).promise;

        // Text layer for selection
        const textContent = await page.getTextContent();
        const textDiv = document.createElement('div');
        textDiv.className = 'textLayer';
        pageDiv.appendChild(textDiv);

        const textLayer = new TextLayer({
          textContentSource: textContent,
          container: textDiv,
          viewport: viewport,
        });
        await textLayer.render();

        // Annotation layer for links/hyperrefs
        const annotationsData = await page.getAnnotations();
        if (annotationsData.length > 0) {
          const annotDiv = document.createElement('div');
          annotDiv.className = 'annotationLayer';
          pageDiv.appendChild(annotDiv);

          const linkService = {
            getDestinationHash: () => '#',
            getAnchorUrl: () => '#',
            addLinkAttributes: (link: HTMLAnchorElement, url: string, newWindow?: boolean) => {
              link.href = url;
              link.target = newWindow ? '_blank' : '_blank';
              link.rel = 'noopener noreferrer';
            },
            goToDestination: async (dest: unknown) => {
              const doc = pdfDocRef.current;
              if (!doc) return;
              try {
                let destArray: any = dest;
                if (typeof dest === 'string') {
                  const destination = await doc.getDestination(dest);
                  if (!destination) return;
                  destArray = destination;
                }
                if (!Array.isArray(destArray)) return;
                const ref = destArray[0];
                const pageIndex = await doc.getPageIndex(ref);
                const targetDiv = pageRefsMap.current.get(pageIndex + 1);
                if (targetDiv) targetDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });
              } catch {
                // destination not found
              }
            },
            executeNamedAction: (action: string) => {
              if (action === 'GoBack') window.history.back();
              else if (action === 'NextPage' || action === 'LastPage' || action === 'FirstPage' || action === 'PrevPage') {
                let targetPage = currentPage;
                if (action === 'NextPage') targetPage = Math.min(numPages, currentPage + 1);
                else if (action === 'PrevPage') targetPage = Math.max(1, currentPage - 1);
                else if (action === 'FirstPage') targetPage = 1;
                else if (action === 'LastPage') targetPage = numPages;
                const targetDiv = pageRefsMap.current.get(targetPage);
                if (targetDiv) targetDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            },
          };

          const annotationLayer = new AnnotationLayer({
            div: annotDiv,
            page,
            viewport,
            linkService,
          } as any);
          await annotationLayer.render({ annotations: annotationsData } as any);
        }

      } catch {
        // Skip failed pages
      }
    }

    renderingRef.current = false;
  }, [scale]);

  // Track current page on scroll
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleScroll = () => {
      const containerRect = container.getBoundingClientRect();
      const containerMid = containerRect.top + containerRect.height / 2;

      let closestPage = 1;
      let closestDist = Infinity;

      pageRefsMap.current.forEach((div, pageNum) => {
        const rect = div.getBoundingClientRect();
        const pageMid = rect.top + rect.height / 2;
        const dist = Math.abs(pageMid - containerMid);
        if (dist < closestDist) {
          closestDist = dist;
          closestPage = pageNum;
        }
      });

      setCurrentPage(closestPage);
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, [numPages]);

  // Listen for text selection within PDF area
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleMouseUp = (e: MouseEvent) => {
      const sel = window.getSelection();
      if (sel && sel.toString().trim()) {
        const text = sel.toString().trim();
        setSelectedText(text);
        setShowCommentInput(false);
        setCommentText('');

        // Position popup near cursor
        const containerRect = container.getBoundingClientRect();
        setSelectionPos({
          x: e.clientX - containerRect.left + container.scrollLeft,
          y: e.clientY - containerRect.top + container.scrollTop - 40,
        });

        // Determine which page the selection is in
        const anchorNode = sel.anchorNode;
        if (anchorNode) {
          const pageEl = (anchorNode instanceof Element ? anchorNode : anchorNode.parentElement)?.closest('[data-page]');
          if (pageEl) {
            setSelectionPage(parseInt(pageEl.getAttribute('data-page') || '1'));
          }
        }
      } else {
        // Only clear if clicking outside popup area
        setTimeout(() => {
          const active = document.activeElement;
          if (!active || !active.closest('.selection-popup')) {
            setSelectedText('');
            setSelectionPos(null);
          }
        }, 200);
      }
    };

    container.addEventListener('mouseup', handleMouseUp);
    return () => container.removeEventListener('mouseup', handleMouseUp);
  }, [numPages]);

  const pageAnnotations = annotations.filter(a => a.page === currentPage);

  const handleAddNote = async (text?: string, page?: number) => {
    const content = text || newNoteText.trim();
    if (!content) return;
    try {
      const resp = await fetch(`${BASE_URL}/api/papers/${paper.id}/annotations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          page: page || currentPage,
          content: content,
          highlightText: text ? content : '',
          color: newNoteColor,
        }),
      });
      if (resp.ok) {
        const ann = await resp.json();
        setAnnotations(prev => [...prev, ann]);
        if (!text) setNewNoteText('');
        setSelectedText('');
        setSelectionPos(null);
        setShowCommentInput(false);
        setCommentText('');
        window.getSelection()?.removeAllRanges();
      }
    } catch { /* ignore */ }
  };

  const handleHighlightWithComment = async () => {
    if (!selectedText || !commentText.trim()) return;
    try {
      const resp = await fetch(`${BASE_URL}/api/papers/${paper.id}/annotations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          page: selectionPage,
          content: commentText.trim(),
          highlightText: selectedText,
          color: newNoteColor,
        }),
      });
      if (resp.ok) {
        const ann = await resp.json();
        setAnnotations(prev => [...prev, ann]);
        setSelectedText('');
        setSelectionPos(null);
        setShowCommentInput(false);
        setCommentText('');
        window.getSelection()?.removeAllRanges();
      }
    } catch { /* ignore */ }
  };

  const handleUpdateNote = async (id: number) => {
    if (!editText.trim()) return;
    try {
      const resp = await fetch(`${BASE_URL}/api/annotations/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: editText.trim() }),
      });
      if (resp.ok) {
        const updated = await resp.json();
        setAnnotations(prev => prev.map(a => a.id === id ? updated : a));
        setEditingId(null);
      }
    } catch { /* ignore */ }
  };

  const handleDeleteNote = async (id: number) => {
    try {
      await fetch(`${BASE_URL}/api/annotations/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      });
      setAnnotations(prev => prev.filter(a => a.id !== id));
    } catch { /* ignore */ }
  };

  const scrollToPage = (page: number) => {
    const pageDiv = pageRefsMap.current.get(page);
    if (pageDiv && containerRef.current) {
      pageDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const zoomIn = () => setScale(s => Math.min(3, s + 0.25));
  const zoomOut = () => setScale(s => Math.max(0.5, s - 0.25));

  if (!pdfUrl) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-50 dark:bg-gray-900">
        <div className="bg-white dark:bg-gray-800 rounded-xl p-8 max-w-md text-center shadow-lg">
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
            No PDF available for this paper. Open in browser instead?
          </p>
          <div className="flex gap-3 justify-center">
            <button onClick={() => { onOpenExternal(paper.url); onClose(); }} className="btn-primary text-sm">
              <ArrowTopRightOnSquareIcon className="h-4 w-4" />
              Open in Browser
            </button>
            <button onClick={onClose} className="btn-secondary text-sm">Cancel</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-white dark:bg-gray-900 overflow-hidden">
        {/* Toolbar */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate max-w-md">
              {paper.title}
            </h3>
            {numPages > 0 && (
              <span className="text-xs text-gray-400 flex-shrink-0">
                Page {currentPage} / {numPages}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button onClick={zoomOut} className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors">
              <MagnifyingGlassMinusIcon className="h-4 w-4 text-gray-600 dark:text-gray-300" />
            </button>
            <span className="text-xs text-gray-500 tabular-nums min-w-[36px] text-center">
              {Math.round(scale * 100)}%
            </span>
            <button onClick={zoomIn} className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors">
              <MagnifyingGlassPlusIcon className="h-4 w-4 text-gray-600 dark:text-gray-300" />
            </button>
            <div className="w-px h-5 bg-gray-300 dark:bg-gray-600 mx-1" />
            <button
              onClick={() => setShowNotes(!showNotes)}
              className={`p-1.5 rounded transition-colors ${showNotes ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-600' : 'hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300'}`}
              title="Toggle notes panel"
            >
              <ChatBubbleLeftIcon className="h-4 w-4" />
            </button>
            <button
              onClick={() => onOpenExternal(pdfUrl)}
              className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
              title="Open in browser"
            >
              <ArrowTopRightOnSquareIcon className="h-4 w-4 text-gray-600 dark:text-gray-300" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
            >
              <XMarkIcon className="h-4 w-4 text-gray-600 dark:text-gray-300" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-hidden flex">
          {/* PDF render area */}
          <div ref={containerRef} className="flex-1 overflow-auto bg-gray-200 dark:bg-gray-950 relative">
            {loading && (
              <div className="flex items-center justify-center py-20">
                <div className="animate-spin h-8 w-8 border-2 border-primary-500 border-t-transparent rounded-full" />
              </div>
            )}
            {error && (
              <div className="flex flex-col items-center justify-center h-full gap-4 text-gray-500 dark:text-gray-400">
                <p className="text-sm">{error}</p>
                <button onClick={() => onOpenExternal(pdfUrl)} className="btn-primary text-sm">
                  <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                  Open in Browser
                </button>
              </div>
            )}
            {!loading && !error && (
              <div className="flex flex-col items-center gap-2 py-4">
                {Array.from({ length: numPages }, (_, i) => i + 1).map(pageNum => (
                  <div
                    key={pageNum}
                    ref={(el) => { if (el) pageRefsMap.current.set(pageNum, el); }}
                    className="pdf-page-container relative shadow-lg bg-white"
                    data-page={pageNum}
                    style={{ '--total-scale-factor': scale, '--scale-round-x': '1px', '--scale-round-y': '1px' } as React.CSSProperties}
                  />
                ))}
              </div>
            )}

            {/* Floating selection popup */}
            {selectedText && selectionPos && (
              <div
                className="selection-popup absolute z-20 bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-600 p-2"
                style={{ left: selectionPos.x, top: selectionPos.y }}
                onClick={(e) => e.stopPropagation()}
              >
                {!showCommentInput ? (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleAddNote(selectedText, selectionPage)}
                      className="px-2 py-1 text-xs font-medium rounded bg-yellow-100 text-yellow-800 hover:bg-yellow-200 transition-colors"
                    >
                      Highlight
                    </button>
                    <button
                      onClick={() => setShowCommentInput(true)}
                      className="px-2 py-1 text-xs font-medium rounded bg-blue-100 text-blue-800 hover:bg-blue-200 transition-colors"
                    >
                      Comment
                    </button>
                    <div className="flex gap-0.5 ml-1">
                      {NOTE_COLORS.map((c) => (
                        <button
                          key={c}
                          onClick={() => setNewNoteColor(c)}
                          className={`w-3.5 h-3.5 rounded-full border ${c === newNoteColor ? 'border-gray-600 scale-125' : 'border-gray-300'}`}
                          style={{ backgroundColor: c === 'yellow' ? '#fef08a' : c === 'blue' ? '#bfdbfe' : c === 'green' ? '#bbf7d0' : c === 'pink' ? '#fbcfe8' : '#e9d5ff' }}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="w-56 space-y-1.5">
                    <p className="text-[10px] text-gray-500 italic truncate">"{selectedText.slice(0, 60)}{selectedText.length > 60 ? '...' : ''}"</p>
                    <textarea
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      rows={2}
                      placeholder="Add your comment..."
                      className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-gray-500 rounded bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 resize-none focus:outline-none focus:ring-1 focus:ring-primary-500"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleHighlightWithComment();
                        if (e.key === 'Escape') { setShowCommentInput(false); setSelectedText(''); setSelectionPos(null); }
                      }}
                    />
                    <div className="flex gap-1">
                      <button
                        onClick={handleHighlightWithComment}
                        disabled={!commentText.trim()}
                        className="px-2 py-0.5 text-xs font-medium rounded bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-40 transition-colors"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => { setShowCommentInput(false); setSelectedText(''); setSelectionPos(null); }}
                        className="px-2 py-0.5 text-xs text-gray-500 hover:text-gray-700"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Notes sidebar */}
          {showNotes && (
            <div className="w-72 border-l border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex flex-col flex-shrink-0">
              <div className="px-3 py-2 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide flex-1">
                    Notes — Page {currentPage}
                  </h4>
                  <input
                    type="number"
                    min={1}
                    max={numPages || 999}
                    value={currentPage}
                    onChange={(e) => {
                      const p = Math.max(1, Math.min(numPages, parseInt(e.target.value) || 1));
                      setCurrentPage(p);
                      scrollToPage(p);
                    }}
                    className="w-12 px-1 py-0.5 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 text-center"
                  />
                </div>
                <p className="text-xs text-gray-400 mt-0.5">
                  {annotations.length} total · {pageAnnotations.length} this page
                </p>
              </div>


              <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
                {pageAnnotations.length === 0 && (
                  <p className="text-xs text-gray-400 italic py-4 text-center">No notes on page {currentPage}</p>
                )}
                {pageAnnotations.map((ann) => (
                  <div
                    key={ann.id}
                    className={`p-2 rounded border text-sm ${COLOR_CLASSES[ann.color] || COLOR_CLASSES.yellow}`}
                  >
                    {editingId === ann.id ? (
                      <div className="space-y-1">
                        <textarea
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          rows={3}
                          className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-gray-500 rounded bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 resize-none focus:outline-none focus:ring-1 focus:ring-primary-500"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleUpdateNote(ann.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                        />
                        <div className="flex gap-1">
                          <button onClick={() => handleUpdateNote(ann.id)} className="text-xs text-primary-600 hover:underline">Save</button>
                          <button onClick={() => setEditingId(null)} className="text-xs text-gray-500 hover:underline">Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        {ann.highlightText && (
                          <p className="text-[10px] text-gray-500 dark:text-gray-400 italic mb-1 line-clamp-2"
                            style={{ borderLeft: `3px solid ${COLOR_BG[ann.color] || COLOR_BG.yellow}`, paddingLeft: '6px' }}
                          >
                            "{ann.highlightText}"
                          </p>
                        )}
                        <p
                          className="text-xs text-gray-800 dark:text-gray-200 whitespace-pre-wrap cursor-pointer"
                          onClick={() => { setEditingId(ann.id); setEditText(ann.content); }}
                        >
                          {ann.content}
                        </p>
                        <div className="flex items-center justify-between mt-1">
                          <span className="text-[10px] text-gray-400">
                            {new Date(ann.createdAt).toLocaleDateString()}
                          </span>
                          <button
                            onClick={() => handleDeleteNote(ann.id)}
                            className="p-0.5 text-gray-400 hover:text-red-500 transition-colors"
                          >
                            <TrashIcon className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Add note */}
              <div className="border-t border-gray-200 dark:border-gray-700 px-3 py-2 space-y-2">
                <textarea
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  rows={2}
                  placeholder={`Add note for page ${currentPage}...`}
                  className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded bg-gray-50 dark:bg-gray-900 text-gray-800 dark:text-gray-200 placeholder-gray-400 resize-none focus:outline-none focus:ring-1 focus:ring-primary-500"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      handleAddNote();
                    }
                  }}
                />
                <div className="flex items-center justify-between">
                  <div className="flex gap-1">
                    {NOTE_COLORS.map((c) => (
                      <button
                        key={c}
                        onClick={() => setNewNoteColor(c)}
                        className={`w-4 h-4 rounded-full border-2 transition-transform ${
                          c === newNoteColor ? 'scale-125 border-gray-600 dark:border-gray-300' : 'border-transparent hover:scale-110'
                        }`}
                        style={{ backgroundColor: c === 'yellow' ? '#fef08a' : c === 'blue' ? '#bfdbfe' : c === 'green' ? '#bbf7d0' : c === 'pink' ? '#fbcfe8' : '#e9d5ff' }}
                      />
                    ))}
                  </div>
                  <button
                    onClick={() => handleAddNote()}
                    disabled={!newNoteText.trim()}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-primary-600 text-white rounded hover:bg-primary-700 disabled:opacity-40 transition-colors"
                  >
                    <PlusIcon className="h-3 w-3" />
                    Add
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
    </div>
  );
}
