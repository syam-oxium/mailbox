'use client';

import type { AttachmentVM } from './types';
import { ImageGrid } from './image-grid';
import { VoicePlayer } from './voice-player';
import { AttachmentCard } from './attachment-card';

/**
 * Renders a message's attachments below its body (§ chat-attachments-whatsapp-plan Feature C), switching
 * on `kind`: images collect into a single grid/lightbox; voice + audio use the player bubble; everything
 * else (file, and — until the invite card lands — event) falls back to the download card.
 */
export function AttachmentList({ attachments }: { attachments: AttachmentVM[] }) {
  if (attachments.length === 0) return null;
  const images = attachments.filter((a) => a.kind === 'image');
  const rest = attachments.filter((a) => a.kind !== 'image');

  return (
    <div className="mt-1.5 space-y-1.5">
      {images.length > 0 && <ImageGrid images={images} />}
      {rest.map((a) =>
        a.kind === 'voice' || a.kind === 'audio' ? (
          <VoicePlayer key={a.id} attachment={a} />
        ) : (
          <AttachmentCard key={a.id} attachment={a} />
        ),
      )}
    </div>
  );
}
