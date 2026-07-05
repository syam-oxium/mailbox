'use client';

import { useCallback, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import type { AttachmentVM } from './types';

/**
 * Full-screen image viewer (§ chat-attachments-whatsapp-plan C1). A backdrop overlay showing one image at
 * a time with prev/next across the message's images, a download button, and Esc / backdrop / X close.
 * All images are served through the `canSee`-gated serve URL. Rendered only in the browser (mounted by a
 * click handler), so no SSR concern.
 */

export interface ImageLightboxProps {
  images: AttachmentVM[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

export function ImageLightbox({ images, index, onIndexChange, onClose }: ImageLightboxProps) {
  const current = images[index];
  const prev = useCallback(
    () => onIndexChange((index - 1 + images.length) % images.length),
    [index, images.length, onIndexChange],
  );
  const next = useCallback(
    () => onIndexChange((index + 1) % images.length),
    [index, images.length, onIndexChange],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'ArrowRight') next();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, prev, next]);

  if (!current) return null;
  const multiple = images.length > 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={current.filename}
      onClick={onClose}
    >
      <button
        type="button"
        aria-label="Close"
        className="absolute right-4 top-4 flex size-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
        onClick={onClose}
      >
        <X className="size-5" aria-hidden="true" />
      </button>
      <a
        href={current.downloadUrl}
        download={current.filename}
        aria-label="Download"
        className="absolute right-16 top-4 flex size-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
        onClick={(e) => e.stopPropagation()}
      >
        <Download className="size-5" aria-hidden="true" />
      </a>

      {multiple && (
        <button
          type="button"
          aria-label="Previous"
          className="absolute left-4 flex size-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          onClick={(e) => {
            e.stopPropagation();
            prev();
          }}
        >
          <ChevronLeft className="size-6" aria-hidden="true" />
        </button>
      )}

      <img
        src={current.url}
        alt={current.filename}
        className="max-h-[85vh] max-w-[90vw] rounded-lg object-contain"
        onClick={(e) => e.stopPropagation()}
      />

      {multiple && (
        <button
          type="button"
          aria-label="Next"
          className="absolute right-4 flex size-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          onClick={(e) => {
            e.stopPropagation();
            next();
          }}
        >
          <ChevronRight className="size-6" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
