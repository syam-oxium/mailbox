'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AttachmentDraftRef } from '@app/lib/chat-attachments';

/**
 * Client-side attachment upload manager (§ chat-attachments-whatsapp-plan Feature D). Owns the draft
 * chips shown above the composer: each picked file / recorded blob is uploaded to
 * `/api/chats/attachments` (which mints the blob key server-side and returns an opaque signed token),
 * tracked with per-file status, and — on send — surfaced as `AttachmentDraftRef[]` for `sendChatMessage`.
 *
 * SSR-safe: `URL.createObjectURL`/`Image`/`fetch` are touched only inside handlers/effects, never at
 * module scope. Object URLs (image previews) are revoked on removal and on unmount so nothing leaks.
 */

export type DraftKind = 'file' | 'image' | 'audio' | 'voice' | 'event';

export interface AttachmentDraft {
  /** Stable client id for the chip (distinct from the server token). */
  localId: string;
  filename: string;
  contentType: string;
  size: number;
  kind: DraftKind;
  status: 'uploading' | 'done' | 'error';
  error?: string;
  /** The signed upload token, set once the upload succeeds — redeemed at send. */
  token?: string;
  /** Object URL for an inline image preview while composing (revoked on remove/unmount). */
  previewUrl?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  waveform?: number[];
}

/** Extra client-computed metadata attached to a recorded voice/audio blob before upload. */
export interface BlobMeta {
  kind: DraftKind;
  durationMs?: number;
  waveform?: number[];
}

interface UploadResponse {
  token: string;
  filename: string;
  contentType: string;
  size: number;
  kind: DraftKind;
}

let seq = 0;
const nextLocalId = (): string => `draft-${(seq += 1)}`;

/** Read an image's natural dimensions from an object URL (best-effort; resolves undefined on failure). */
function readImageSize(url: string): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => resolve({});
      img.src = url;
    } catch {
      resolve({});
    }
  });
}

export interface UseAttachmentUploads {
  drafts: AttachmentDraft[];
  /** True while any draft is still uploading (send should wait / show a spinner). */
  uploading: boolean;
  /** True when there is at least one successfully-uploaded draft ready to send. */
  hasReady: boolean;
  addFiles: (files: FileList | File[]) => void;
  addBlob: (blob: Blob, filename: string, meta: BlobMeta) => void;
  /**
   * Attach an already-created event (.ics) from its signed upload token — no file upload happens (the
   * event was serialized + stored by `createEventAttachmentAction`, which returned the token). The draft
   * is inserted already `done` so it sends through the identical draft→ref path as an uploaded file.
   */
  addEvent: (payload: {
    token: string;
    filename: string;
    contentType: string;
    size: number;
  }) => void;
  removeDraft: (localId: string) => void;
  clear: () => void;
  /** The refs for a send: only successfully-uploaded drafts, shaped for `sendChatMessage`. */
  toRefs: () => AttachmentDraftRef[];
}

export function useAttachmentUploads(conversationId: string | null): UseAttachmentUploads {
  const [drafts, setDrafts] = useState<AttachmentDraft[]>([]);
  // Track object URLs so unmount revokes every one (React state may already be gone by then).
  const objectUrls = useRef<Set<string>>(new Set());

  useEffect(
    () => () => {
      for (const url of objectUrls.current) URL.revokeObjectURL(url);
      objectUrls.current.clear();
    },
    [],
  );

  const patch = useCallback((localId: string, next: Partial<AttachmentDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.localId === localId ? { ...d, ...next } : d)));
  }, []);

  const upload = useCallback(
    async (localId: string, file: Blob, filename: string) => {
      if (!conversationId) return;
      try {
        const form = new FormData();
        form.set('conversationId', conversationId);
        form.set('file', file, filename);
        const res = await fetch('/api/chats/attachments', { method: 'POST', body: form });
        if (!res.ok) {
          const msg =
            res.status === 413
              ? 'File too large'
              : res.status === 415
                ? 'Unsupported file type'
                : 'Upload failed';
          patch(localId, { status: 'error', error: msg });
          return;
        }
        const data = (await res.json()) as UploadResponse;
        patch(localId, { status: 'done', token: data.token, size: data.size });
      } catch {
        patch(localId, { status: 'error', error: 'Upload failed' });
      }
    },
    [conversationId, patch],
  );

  const addFiles = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files);
      for (const file of list) {
        const localId = nextLocalId();
        const isImage = file.type.startsWith('image/');
        let previewUrl: string | undefined;
        if (isImage) {
          previewUrl = URL.createObjectURL(file);
          objectUrls.current.add(previewUrl);
        }
        const draft: AttachmentDraft = {
          localId,
          filename: file.name || 'attachment',
          contentType: file.type,
          size: file.size,
          kind: isImage ? 'image' : file.type.startsWith('audio/') ? 'audio' : 'file',
          status: 'uploading',
          ...(previewUrl ? { previewUrl } : {}),
        };
        setDrafts((prev) => [...prev, draft]);
        // Enrich image dimensions in parallel with the upload (both best-effort).
        if (previewUrl) {
          void readImageSize(previewUrl).then((dims) => patch(localId, dims));
        }
        void upload(localId, file, draft.filename);
      }
    },
    [patch, upload],
  );

  const addBlob = useCallback(
    (blob: Blob, filename: string, meta: BlobMeta) => {
      const localId = nextLocalId();
      const draft: AttachmentDraft = {
        localId,
        filename,
        contentType: blob.type,
        size: blob.size,
        kind: meta.kind,
        status: 'uploading',
        ...(meta.durationMs ? { durationMs: meta.durationMs } : {}),
        ...(meta.waveform ? { waveform: meta.waveform } : {}),
      };
      setDrafts((prev) => [...prev, draft]);
      void upload(localId, blob, filename);
    },
    [upload],
  );

  const addEvent = useCallback(
    (payload: { token: string; filename: string; contentType: string; size: number }) => {
      const localId = nextLocalId();
      setDrafts((prev) => [
        ...prev,
        {
          localId,
          filename: payload.filename,
          contentType: payload.contentType,
          size: payload.size,
          kind: 'event',
          status: 'done',
          token: payload.token,
        },
      ]);
    },
    [],
  );

  const removeDraft = useCallback((localId: string) => {
    setDrafts((prev) => {
      const found = prev.find((d) => d.localId === localId);
      if (found?.previewUrl) {
        URL.revokeObjectURL(found.previewUrl);
        objectUrls.current.delete(found.previewUrl);
      }
      return prev.filter((d) => d.localId !== localId);
    });
  }, []);

  const clear = useCallback(() => {
    setDrafts((prev) => {
      for (const d of prev) {
        if (d.previewUrl) {
          URL.revokeObjectURL(d.previewUrl);
          objectUrls.current.delete(d.previewUrl);
        }
      }
      return [];
    });
  }, []);

  const toRefs = useCallback(
    (): AttachmentDraftRef[] =>
      drafts
        .filter((d) => d.status === 'done' && d.token)
        .map((d) => ({
          token: d.token!,
          kind: d.kind,
          ...(d.width ? { width: d.width } : {}),
          ...(d.height ? { height: d.height } : {}),
          ...(d.durationMs ? { durationMs: d.durationMs } : {}),
          ...(d.waveform ? { waveform: d.waveform } : {}),
        })),
    [drafts],
  );

  return {
    drafts,
    uploading: drafts.some((d) => d.status === 'uploading'),
    hasReady: drafts.some((d) => d.status === 'done' && d.token),
    addFiles,
    addBlob,
    addEvent,
    removeDraft,
    clear,
    toRefs,
  };
}
