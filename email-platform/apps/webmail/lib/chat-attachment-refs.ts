import { randomBytes } from 'node:crypto';
import { normalizeEmail, type Attachment } from '@email-platform/chat';
import {
  clampInt,
  clampWaveform,
  resolveKind,
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_DIMENSION,
  MAX_DURATION_MS,
  type AttachmentDraftRef,
} from './chat-attachments';
import { verifyUploadToken } from './chat-upload-token';

const STORAGE_KEY = /^att_[A-Za-z0-9_-]+$/;

/**
 * The send-boundary trust check for chat attachments — the airtight half of the confused-deputy fix.
 * Turns client attachment refs into validated, SERVER-BUILT `Attachment`s. Each ref's opaque token is
 * verified (HMAC + expiry) and must be bound to THIS conversation and THIS sender, so a client can never
 * attach a blob it did not upload here (or name a mail/other blob key). Every stored field
 * (storageKey/contentType/size/filename) comes from the SIGNED token, not client JSON; only the
 * presentational hints come from the client, clamped. Throws (rejecting the whole send) on any
 * expired/foreign/malformed token. `now` and `mintId` are injected so this is deterministically testable.
 */
export function buildAttachments(
  conversationId: string,
  sender: string,
  refs: AttachmentDraftRef[] | undefined,
  now: number = Date.now(),
  mintId: () => string = () => `att_${randomBytes(18).toString('base64url')}`,
): Attachment[] {
  if (!refs || refs.length === 0) return [];
  if (refs.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    throw new Error(`At most ${MAX_ATTACHMENTS_PER_MESSAGE} attachments per message.`);
  }
  const expectedUploader = normalizeEmail(sender);
  return refs.map((ref) => {
    const claims = verifyUploadToken(ref.token, now);
    if (!claims) throw new Error('An attachment upload expired — re-attach and try again.');
    if (claims.conversationId !== conversationId || claims.uploader !== expectedUploader) {
      throw new Error('An attachment does not belong to this conversation.');
    }
    if (!STORAGE_KEY.test(claims.storageKey)) throw new Error('Malformed attachment.');
    const kind = resolveKind(ref.kind, claims.contentType);
    const width = clampInt(ref.width, MAX_DIMENSION);
    const height = clampInt(ref.height, MAX_DIMENSION);
    const durationMs = clampInt(ref.durationMs, MAX_DURATION_MS);
    const waveform = kind === 'voice' ? clampWaveform(ref.waveform) : undefined;
    return {
      // Fresh per-attachment id for the serve URL — distinct from the blob key so the key never leaks.
      id: mintId(),
      filename: claims.filename,
      contentType: claims.contentType,
      size: claims.size,
      storageKey: claims.storageKey,
      kind,
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
      ...(durationMs ? { durationMs } : {}),
      ...(waveform ? { waveform } : {}),
    };
  });
}
