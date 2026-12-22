import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { Download, ExternalLink, FileText, Loader2, Lock, X } from 'lucide-react';
import { db } from '../lib/firebase.ts';

interface PdfViewerModalProps {
  pdfUrl: string | null;
  fileName?: string;
  title?: string;
  onClose: () => void;
}

function base64ToPdfBlobUrl(base64Data: string): string {
  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'application/pdf' });
  return URL.createObjectURL(blob);
}

export function PdfViewerModal({ pdfUrl, fileName = 'investment-proposal.pdf', title, onClose }: PdfViewerModalProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!pdfUrl) {
      setResolvedUrl(null);
      setError('');
      return;
    }

    let createdBlobUrl: string | null = null;
    let cancelled = false;

    const loadPdf = async () => {
      setLoading(true);
      setError('');
      try {
        if (pdfUrl.startsWith('/api/pdf/')) {
          const pdfId = pdfUrl.slice('/api/pdf/'.length).split('?')[0];
          // Try direct server proxy first for public PDFs
          const res = await fetch(pdfUrl, { method: 'HEAD' });
          if (res.ok && !cancelled) {
            setResolvedUrl(pdfUrl);
            setLoading(false);
            return;
          }
          // Fallback to authenticated Firestore client SDK (supports connected_only PDFs!)
          if (pdfId) {
            const snap = await getDoc(doc(db, 'pdf_assets', pdfId));
            if (snap.exists() && !cancelled) {
              const data = snap.data() as { base64Data?: string; isActive?: boolean };
              if (data.isActive !== false && data.base64Data) {
                createdBlobUrl = base64ToPdfBlobUrl(data.base64Data);
                setResolvedUrl(createdBlobUrl);
                setLoading(false);
                return;
              }
            }
          }
          if (!cancelled) {
            setError('This investment proposal PDF is restricted or unavailable. Connect with the business owner to request access.');
          }
        } else {
          setResolvedUrl(pdfUrl);
        }
      } catch {
        if (!cancelled) {
          setError('You do not have permission to view this proposal PDF yet. Send a connection request to unlock access.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadPdf();

    return () => {
      cancelled = true;
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    };
  }, [pdfUrl]);

  useEffect(() => {
    if (!pdfUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pdfUrl, onClose]);

  if (!pdfUrl) return null;

  const downloadHref = resolvedUrl
    ? resolvedUrl.startsWith('/api/pdf/')
      ? `${resolvedUrl}?download=1`
      : resolvedUrl
    : pdfUrl.startsWith('/api/pdf/')
      ? `${pdfUrl}?download=1`
      : pdfUrl;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[90] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`PDF Proposal: ${title || fileName}`}
    >
      <div className="bg-white rounded-2xl border border-slate-200 max-w-5xl w-full h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-[#4F46E5] shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm text-[#0F172A] truncate">
                {title || 'Investment Proposal PDF'}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">{fileName}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {resolvedUrl && (
              <>
                <a
                  href={downloadHref}
                  download={fileName}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0F172A] text-white rounded-lg hover:bg-[#1E1B4B]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </a>
                <a
                  href={resolvedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white rounded-lg hover:bg-slate-100"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Tab
                </a>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
              aria-label="Close PDF preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 flex items-center justify-center overflow-hidden">
          {loading ? (
            <div className="flex flex-col items-center gap-2 text-sm text-slate-600">
              <Loader2 className="w-6 h-6 animate-spin text-[#4F46E5]" />
              <span>Loading proposal document...</span>
            </div>
          ) : error ? (
            <div className="max-w-md text-center p-8 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <p className="font-display font-bold text-base text-[#0F172A]">Proposal Access Restricted</p>
              <p className="text-xs text-slate-600 leading-relaxed">{error}</p>
            </div>
          ) : resolvedUrl ? (
            <iframe
              src={resolvedUrl}
              title={title || fileName}
              className="w-full h-full border-0 bg-white"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
