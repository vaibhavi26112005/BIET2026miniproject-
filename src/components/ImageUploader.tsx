import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ImagePlus, Maximize2, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { SafeImage } from './BrandLogo.tsx';
import { ImageLightbox, type LightboxImageState } from './ImageLightbox.tsx';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_EXT_RE = /\.(jpg|jpeg|png|webp)$/i;
const MAX_SIZE_BYTES = 5 * 1024 * 1024;

interface ImageUploaderProps {
  label: string;
  helperText?: string;
  multiple?: boolean;
  maxFiles?: number;
  existingUrls: string[];
  pendingFiles: File[];
  onPendingFilesChange: (files: File[]) => void;
  onUploadExistingFiles?: (files: File[]) => Promise<void>;
  onReplaceExistingUrl?: (oldUrl: string, file: File) => Promise<void>;
  onDeleteExistingUrl?: (url: string) => Promise<void>;
  uploading?: boolean;
  progressPct?: number;
}

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_EXT_RE.test(file.name) && !ALLOWED_MIMES.has(file.type.toLowerCase())) {
    return `"${file.name}" is not a supported format. Allowed formats: JPG, JPEG, PNG, WEBP.`;
  }
  if (file.type && !ALLOWED_MIMES.has(file.type.toLowerCase())) {
    return `"${file.name}" has unsupported MIME type (${file.type}). Use JPG, PNG, or WEBP.`;
  }
  if (file.size > MAX_SIZE_BYTES) {
    return `"${file.name}" exceeds the 5 MB file size limit.`;
  }
  return null;
}

export function ImageUploader({
  label,
  helperText = 'Supports JPG, JPEG, PNG, WEBP (max 5 MB each). Saved permanently across sessions.',
  multiple = false,
  maxFiles = 6,
  existingUrls,
  pendingFiles,
  onPendingFilesChange,
  onUploadExistingFiles,
  onReplaceExistingUrl,
  onDeleteExistingUrl,
  uploading = false,
  progressPct = 0,
}: ImageUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [replaceTarget, setReplaceTarget] = useState<{ kind: 'existing' | 'pending'; key: string | number } | null>(null);
  const [localError, setLocalError] = useState('');
  const [localSuccess, setLocalSuccess] = useState('');
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [lightboxImg, setLightboxImg] = useState<LightboxImageState | null>(null);

  useEffect(() => {
    setBrokenUrls((prev) => {
      const next: Record<string, boolean> = {};
      for (const u of existingUrls) {
        if (prev[u]) next[u] = true;
      }
      return next;
    });
  }, [existingUrls]);

  const hasExpiredImages = existingUrls.some((u) => brokenUrls[u]);

  // Transient preview URLs solely for unsaved File objects prior to upload
  const pendingPreviews = useMemo(
    () =>
      pendingFiles.map((file, idx) => ({
        idx,
        file,
        previewUrl: URL.createObjectURL(file),
      })),
    [pendingFiles],
  );

  useEffect(() => {
    return () => {
      pendingPreviews.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, [pendingPreviews]);

  const handleSelectFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (picked.length === 0) return;

    setLocalError('');
    setLocalSuccess('');

    const valid: File[] = [];
    for (const f of picked) {
      const err = validateImageFile(f);
      if (err) {
        setLocalError(err);
        return;
      }
      valid.push(f);
    }

    if (!multiple) {
      const single = valid.slice(0, 1);
      if (onUploadExistingFiles) {
        try {
          if (existingUrls.length > 0 && onReplaceExistingUrl) {
            await onReplaceExistingUrl(existingUrls[0], single[0]);
          } else {
            await onUploadExistingFiles(single);
          }
          setLocalSuccess('Image uploaded and saved permanently.');
        } catch (err: unknown) {
          setLocalError(err instanceof Error ? err.message : 'Failed to upload image.');
        }
      } else {
        onPendingFilesChange(single);
      }
      return;
    }

    const totalCount = existingUrls.length + (onUploadExistingFiles ? 0 : pendingFiles.length) + valid.length;
    if (totalCount > maxFiles) {
      setLocalError(`You can attach up to ${maxFiles} images.`);
      return;
    }

    if (onUploadExistingFiles) {
      try {
        await onUploadExistingFiles(valid);
        setLocalSuccess(`${valid.length} image(s) uploaded and saved permanently.`);
      } catch (err: unknown) {
        setLocalError(err instanceof Error ? err.message : 'Failed to upload images.');
      }
    } else {
      onPendingFilesChange([...pendingFiles, ...valid]);
    }
  };

  const handleReplacePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = replaceTarget;
    setReplaceTarget(null);
    if (!file || !target) return;

    setLocalError('');
    setLocalSuccess('');
    const err = validateImageFile(file);
    if (err) {
      setLocalError(err);
      return;
    }

    if (target.kind === 'pending' && typeof target.key === 'number') {
      const next = [...pendingFiles];
      next[target.key] = file;
      onPendingFilesChange(next);
      return;
    }

    if (target.kind === 'existing' && typeof target.key === 'string' && onReplaceExistingUrl) {
      try {
        await onReplaceExistingUrl(target.key, file);
        setLocalSuccess('Image replaced and persisted.');
      } catch (errObj: unknown) {
        setLocalError(errObj instanceof Error ? errObj.message : 'Failed to replace image.');
      }
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-700">{label}</label>
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1E1B4B] bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          {multiple ? 'Upload Images from Device' : existingUrls.length > 0 || pendingFiles.length > 0 ? 'Replace Image' : 'Upload Image from Device'}
        </button>
      </div>

      <p className="text-[11px] text-slate-500">{helperText}</p>

      <input
        ref={fileInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        multiple={multiple}
        onChange={handleSelectFiles}
        className="hidden"
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={handleReplacePicked}
        className="hidden"
      />

      {uploading && (
        <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-[#1E1B4B]">
            <span className="inline-flex items-center gap-1.5">
              <UploadCloud className="w-4 h-4 animate-pulse" />
              Uploading image(s) to persistent storage...
            </span>
            <span className="font-mono tabular-nums">{progressPct}%</span>
          </div>
          <div className="h-1.5 bg-indigo-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#4F46E5] transition-all duration-150"
              style={{ width: `${Math.max(8, progressPct)}%` }}
            />
          </div>
        </div>
      )}

      {localError && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      {localSuccess && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{localSuccess}</span>
        </div>
      )}

      {hasExpiredImages && (
        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>A previous temporary image expired after a server restart. Click Replace or Upload above to save it permanently in cloud storage.</span>
        </div>
      )}

      {(existingUrls.length > 0 || pendingPreviews.length > 0) && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
          {existingUrls.map((url, idx) => {
            const isBroken = Boolean(brokenUrls[url]);
            return (
              <div
                key={`${url}_${idx}`}
                className={`border rounded-xl overflow-hidden flex flex-col ${
                  isBroken ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="relative aspect-video bg-white overflow-hidden border-b border-slate-200 group">
                  <SafeImage
                    src={url}
                    alt={`Uploaded ${idx + 1}`}
                    fallbackTitle={isBroken ? 'Re-upload needed' : undefined}
                    onLoadError={() => setBrokenUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }))}
                    onLoadSuccess={() => setBrokenUrls((prev) => (prev[url] ? { ...prev, [url]: false } : prev))}
                    className="w-full h-full object-cover"
                  />
                  {!isBroken && (
                    <button
                      type="button"
                      onClick={() => setLightboxImg({ src: url, alt: `${label} — Photo ${idx + 1}` })}
                      title="View full image"
                      className="absolute bottom-1.5 right-1.5 p-1 rounded-md bg-slate-900/75 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Maximize2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="p-2 flex items-center justify-between gap-1 text-[11px]">
                  <span
                    className={`font-medium truncate ${isBroken ? 'text-amber-700' : 'text-emerald-700'}`}
                    title={isBroken ? 'Previous temporary image expired — re-upload to save permanently' : 'Saved permanently in cloud storage'}
                  >
                    {isBroken ? 'Expired — Re-upload' : 'Saved permanently'}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {onReplaceExistingUrl && (
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => {
                        setReplaceTarget({ kind: 'existing', key: url });
                        replaceInputRef.current?.click();
                      }}
                      title="Replace image"
                      className="p-1 text-slate-600 hover:text-[#4F46E5] hover:bg-white rounded cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {onDeleteExistingUrl && (
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={async () => {
                        setLocalError('');
                        setLocalSuccess('');
                        try {
                          await onDeleteExistingUrl(url);
                          setLocalSuccess('Image deleted.');
                        } catch (err: unknown) {
                          setLocalError(err instanceof Error ? err.message : 'Failed to delete image.');
                        }
                      }}
                      title="Delete image"
                      className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
            );
          })}

          {pendingPreviews.map((p) => (
            <div key={`${p.file.name}_${p.idx}`} className="border border-indigo-200 rounded-xl overflow-hidden bg-indigo-50/40 flex flex-col">
              <div className="relative aspect-video bg-white overflow-hidden border-b border-indigo-100 group">
                <img src={p.previewUrl} alt={p.file.name} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setLightboxImg({ src: p.previewUrl, alt: p.file.name })}
                  title="View full image"
                  className="absolute bottom-1.5 right-1.5 p-1 rounded-md bg-slate-900/75 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3" />
                </button>
              </div>
              <div className="p-2 flex items-center justify-between gap-1 text-[11px]">
                <span className="text-[#4F46E5] font-medium truncate" title={p.file.name}>
                  Ready to upload
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => {
                      setReplaceTarget({ kind: 'pending', key: p.idx });
                      replaceInputRef.current?.click();
                    }}
                    title="Replace selection"
                    className="p-1 text-slate-600 hover:text-[#4F46E5] hover:bg-white rounded cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => onPendingFilesChange(pendingFiles.filter((_, i) => i !== p.idx))}
                    title="Remove selection"
                    className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ImageLightbox image={lightboxImg} onClose={() => setLightboxImg(null)} />
    </div>
  );
}
