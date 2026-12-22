import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Maximize2, X } from 'lucide-react';
import { SafeImage } from './BrandLogo.tsx';
import { SPRING_SNAPPY } from './MotionPrimitives.tsx';

export interface LightboxImageState {
  src: string;
  alt: string;
}

export function ImageLightbox({
  image,
  onClose,
}: {
  image: LightboxImageState | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [image, onClose]);

  return (
    <AnimatePresence>
      {image && (
        <motion.div
          key="global-image-lightbox"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[100] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label={`Full image preview: ${image.alt}`}
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            aria-label="Close full image"
          >
            <X className="w-5 h-5" />
          </button>
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={SPRING_SNAPPY}
            className="max-w-5xl w-full max-h-[90vh] flex flex-col items-center gap-3"
          >
            <SafeImage
              src={image.src}
              alt={image.alt}
              className="max-h-[82vh] max-w-full w-auto h-auto object-contain rounded-xl shadow-2xl bg-slate-900"
              fallbackTitle={image.alt}
            />
            <p className="text-xs sm:text-sm text-slate-200 font-medium text-center truncate max-w-xl">
              {image.alt}
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function LandscapeImage16x9({
  src,
  alt,
  fallbackTitle,
  className = '',
  imgClassName = '',
  onExpand,
  showExpandHint = false,
}: {
  src?: string;
  alt: string;
  fallbackTitle?: string;
  className?: string;
  imgClassName?: string;
  onExpand?: (img: LightboxImageState) => void;
  showExpandHint?: boolean;
}) {
  const canExpand = Boolean(onExpand && src);

  return (
    <div className={`relative w-full aspect-video overflow-hidden bg-slate-100 ${className}`}>
      <SafeImage
        src={src}
        alt={alt}
        fallbackTitle={fallbackTitle || alt}
        className={`w-full h-full object-cover ${imgClassName}`}
      />
      {canExpand && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (src && onExpand) onExpand({ src, alt });
          }}
          title="View full image"
          aria-label={`View full image of ${alt}`}
          className={`absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white text-[11px] font-medium backdrop-blur-xs transition-opacity cursor-pointer ${
            showExpandHint ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
          }`}
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Full Image</span>
        </button>
      )}
    </div>
  );
}
