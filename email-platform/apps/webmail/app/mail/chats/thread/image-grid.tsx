'use client';

import { useState } from 'react';
import { cn } from '@email-platform/ui';
import type { AttachmentVM } from './types';
import { ImageLightbox } from './image-lightbox';

/**
 * Image attachment grid (§ chat-attachments-whatsapp-plan C1). 1 image → a single large thumbnail;
 * 2–4 → a 2-column grid; >4 → the first four with a "+N" overlay on the last. Clicking any thumbnail
 * opens the lightbox across all of the message's images. Stored width/height reserve the aspect ratio
 * (best-effort) to limit layout shift. Bytes come through the `canSee`-gated serve URL.
 */
export function ImageGrid({ images }: { images: AttachmentVM[] }) {
  const [lightbox, setLightbox] = useState<number | null>(null);
  if (images.length === 0) return null;

  const shown = images.slice(0, 4);
  const overflow = images.length - shown.length;
  const single = images.length === 1;

  return (
    <>
      <div className={cn('grid max-w-md gap-1', single ? 'grid-cols-1' : 'grid-cols-2')}>
        {shown.map((img, i) => {
          const isLastShown = i === shown.length - 1;
          const showOverflow = overflow > 0 && isLastShown;
          return (
            <button
              key={img.id}
              type="button"
              onClick={() => setLightbox(i)}
              className={cn(
                'relative overflow-hidden rounded-lg bg-muted ring-1 ring-border',
                single ? 'aspect-auto' : 'aspect-square',
              )}
              aria-label={`Open ${img.filename}`}
            >
              <img
                src={img.url}
                alt={img.filename}
                className={cn(
                  'h-full w-full object-cover',
                  single && 'max-h-80 w-auto object-contain',
                )}
                loading="lazy"
              />
              {showOverflow && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-lg font-semibold text-white">
                  +{overflow}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {lightbox != null && (
        <ImageLightbox
          images={images}
          index={lightbox}
          onIndexChange={setLightbox}
          onClose={() => setLightbox(null)}
        />
      )}
    </>
  );
}
