import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { Building2 } from 'lucide-react';
import { db } from '../lib/firebase.ts';

export const BRAND_LOGO_SRC = '/assets/aistudio/Screenshot_2026-12-22_203030_0cd7a0ea.png';

export function BrandLogo({ compact = false, dark = false }: { compact?: boolean; dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <span
        className={`inline-flex items-center justify-center w-8 h-8 rounded-[9px] bg-white overflow-hidden p-0.5 shrink-0 ${
          dark ? 'shadow-sm ring-1 ring-white/20' : 'border border-slate-200/90 shadow-xs'
        }`}
        aria-hidden="true"
      >
        <img
          src={BRAND_LOGO_SRC}
          alt="BIZCONNECT AI"
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain block"
        />
      </span>
      {!compact && (
        <span
          className={`font-display font-bold tracking-tight text-lg ${
            dark ? 'text-white' : 'text-[#0F172A]'
          }`}
        >
          BIZCONNECT{' '}
          <span className={dark ? 'text-[#A78BFA]' : 'text-[#6D28D9]'}>AI</span>
        </span>
      )}
    </span>
  );
}

function base64ToBlobUrl(base64Data: string, mimeType: string): string {
  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'image/webp' });
  return URL.createObjectURL(blob);
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackTitle,
  onLoadError,
  onLoadSuccess,
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  onLoadError?: () => void;
  onLoadSuccess?: () => void;
}) {
  const [resolvedSrc, setResolvedSrc] = useState<string | undefined>(src);
  const [failed, setFailed] = useState(false);
  const [triedSdkFallback, setTriedSdkFallback] = useState(false);

  useEffect(() => {
    setResolvedSrc(src);
    setFailed(false);
    setTriedSdkFallback(false);
  }, [src]);

  useEffect(() => {
    return () => {
      if (resolvedSrc && resolvedSrc.startsWith('blob:')) {
        URL.revokeObjectURL(resolvedSrc);
      }
    };
  }, [resolvedSrc]);

  const handleImgError = async () => {
    if (src && src.startsWith('/api/media/') && !triedSdkFallback) {
      setTriedSdkFallback(true);
      const mediaId = src.slice('/api/media/'.length).split('?')[0];
      if (mediaId) {
        try {
          const snap = await getDoc(doc(db, 'media_assets', mediaId));
          if (snap.exists()) {
            const data = snap.data() as { base64Data?: string; mimeType?: string; isActive?: boolean };
            if (data.isActive !== false && data.base64Data) {
              const blobUrl = base64ToBlobUrl(data.base64Data, data.mimeType || 'image/webp');
              setResolvedSrc(blobUrl);
              setFailed(false);
              return;
            }
          }
        } catch {
          // Fall through to placeholder
        }
      }
    }
    setFailed(true);
    if (onLoadError) onLoadError();
  };

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50 text-slate-500 p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Building2 className="w-7 h-7 text-[#1E1B4B]/50 mb-1.5" />
        <span className="text-xs font-medium text-slate-600 line-clamp-2 max-w-[180px]">
          {fallbackTitle || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={() => {
        if (onLoadSuccess) onLoadSuccess();
      }}
      onError={() => {
        void handleImgError();
      }}
      className={className}
    />
  );
}
