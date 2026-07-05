/**
 * Per-category upload limits + base-kind derivation for chat attachments
 * (§ chat-attachments-whatsapp-plan A6). Shared by the upload route (allowlist enforcement) and the
 * send action (re-validation at the trust boundary). Content-types are matched param-stripped and
 * lowercased; anything not listed is rejected (415). SVG is deliberately absent (it can carry script).
 *
 * PURE + client-safe: this module imports no Node built-ins (the crypto-backed token redemption lives
 * in `chat-attachment-refs.ts`), so the composer may import `AttachmentDraftRef`/`AttachmentKind` hints
 * from here without pulling server-only code into the browser bundle.
 */
import type { AttachmentKind } from '@email-platform/chat';

const MB = 1024 * 1024;

/** The base render kind derived purely from content-type. `voice` is a client-only refinement of
 * `audio` applied in the send action — never here, so the server view is content-type-driven. */
export type BaseAttachmentKind = 'image' | 'audio' | 'event' | 'file';

interface Category {
  maxBytes: number;
  kind: BaseAttachmentKind;
}

/** contentType (normalized) -> its category. The single allowlist for the chat upload route. */
const CATEGORIES: Record<string, Category> = {
  // Images (raster only; SVG excluded)
  'image/png': { maxBytes: 10 * MB, kind: 'image' },
  'image/jpeg': { maxBytes: 10 * MB, kind: 'image' },
  'image/gif': { maxBytes: 10 * MB, kind: 'image' },
  'image/webp': { maxBytes: 10 * MB, kind: 'image' },
  // Audio (covers both "audio file" and recorded voice notes — voice vs audio is a client hint)
  'audio/mpeg': { maxBytes: 25 * MB, kind: 'audio' },
  'audio/mp4': { maxBytes: 25 * MB, kind: 'audio' },
  'audio/ogg': { maxBytes: 25 * MB, kind: 'audio' },
  'audio/wav': { maxBytes: 25 * MB, kind: 'audio' },
  'audio/webm': { maxBytes: 25 * MB, kind: 'audio' },
  // Calendar event (a stored .ics rendered by EventInviteCard)
  'text/calendar': { maxBytes: 256 * 1024, kind: 'event' },
  // Documents
  'application/pdf': { maxBytes: 25 * MB, kind: 'file' },
  'text/plain': { maxBytes: 25 * MB, kind: 'file' },
  'text/csv': { maxBytes: 25 * MB, kind: 'file' },
  'application/zip': { maxBytes: 25 * MB, kind: 'file' },
  'application/msword': { maxBytes: 25 * MB, kind: 'file' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    maxBytes: 25 * MB,
    kind: 'file',
  },
  'application/vnd.ms-excel': { maxBytes: 25 * MB, kind: 'file' },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
    maxBytes: 25 * MB,
    kind: 'file',
  },
  'application/vnd.ms-powerpoint': { maxBytes: 25 * MB, kind: 'file' },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': {
    maxBytes: 25 * MB,
    kind: 'file',
  },
};

/** Hard cap on attachments per message (bounds fan-out + store bloat). */
export const MAX_ATTACHMENTS_PER_MESSAGE = 10;

/** Lowercase + drop any `; charset=...`/`; codecs=...` parameter so the allowlist can't be bypassed. */
export function normalizeContentType(raw: string): string {
  return (raw || '').split(';')[0]!.trim().toLowerCase();
}

/** The category for a content-type, or null when it is not allowlisted. */
export function categoryFor(contentType: string): Category | null {
  return CATEGORIES[normalizeContentType(contentType)] ?? null;
}

/** The base render kind for a content-type (image/audio/event/file); `file` for anything unlisted. */
export function baseKindFor(contentType: string): BaseAttachmentKind {
  return categoryFor(contentType)?.kind ?? 'file';
}

/**
 * A client's reference to an already-uploaded attachment: the opaque upload token (from
 * `/api/chats/attachments`) plus presentational hints. The token carries every security-relevant fact
 * (storageKey, conversation, uploader, contentType, size, filename) HMAC-signed; the hints (image dims,
 * audio duration, voice waveform) are clamped but never trusted for anything security-relevant.
 */
export interface AttachmentDraftRef {
  token: string;
  kind?: AttachmentKind;
  width?: number;
  height?: number;
  durationMs?: number;
  waveform?: number[];
}

export const MAX_DIMENSION = 10_000;
export const MAX_DURATION_MS = 24 * 60 * 60 * 1000;
export const MAX_WAVEFORM_SAMPLES = 64;

/** A positive, finite integer clamped to `max`, or undefined for anything else (untrusted hint). */
export function clampInt(v: unknown, max: number): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v > 0
    ? Math.min(Math.floor(v), max)
    : undefined;
}

/** Clamp a voice waveform to ≤64 samples each in 0..1; coerces non-numeric entries to 0. */
export function clampWaveform(v: unknown): number[] | undefined {
  if (!Array.isArray(v) || v.length === 0) return undefined;
  const out = v
    .slice(0, MAX_WAVEFORM_SAMPLES)
    .map((n) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0));
  return out.length ? out : undefined;
}

/**
 * Resolve the stored render kind: honor a `'voice'` hint ONLY over an audio blob (voice vs audio is the
 * one distinction content-type can't make); otherwise the base kind derived from the token-signed
 * content-type. Never trusts any other client-supplied kind — a lie only mis-renders the sender's own
 * message and can never change how the blob is served.
 */
export function resolveKind(
  clientKind: AttachmentKind | undefined,
  contentType: string,
): AttachmentKind {
  const base = baseKindFor(contentType);
  if (clientKind === 'voice' && base === 'audio') return 'voice';
  return base;
}
