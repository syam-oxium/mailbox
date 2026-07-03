/**
 * Attachment size handling (Doc-1 SYS-NFR-003): 25 MB send / 50 MB receive, accounting for the
 * ~33% base64 transfer-encoding overhead, with auto-conversion of oversized attachments to a
 * storage link instead of a hard failure.
 */

export const MB = 1024 * 1024;
export const SEND_LIMIT_BYTES = 25 * MB;
export const RECEIVE_LIMIT_BYTES = 50 * MB;
/** base64 inflates payloads by ~33%. */
export const ENCODING_OVERHEAD = 1.33;

export interface Attachment {
  filename: string;
  bytes: number;
}

export type AttachmentAction =
  | { kind: 'inline'; filename: string }
  | { kind: 'convert-to-link'; filename: string; reason: string }
  | { kind: 'reject'; filename: string; reason: string };

/** Wire size after transfer encoding. */
export function encodedSize(bytes: number): number {
  return Math.ceil(bytes * ENCODING_OVERHEAD);
}

/**
 * Decide how each outbound attachment is handled. Attachments whose *encoded* size would exceed the
 * send limit are auto-converted to a link rather than bouncing the message.
 */
export function planOutboundAttachments(attachments: Attachment[]): AttachmentAction[] {
  return attachments.map((a) => {
    if (a.bytes <= 0) {
      return { kind: 'reject', filename: a.filename, reason: 'Empty attachment.' };
    }
    if (encodedSize(a.bytes) > SEND_LIMIT_BYTES) {
      return {
        kind: 'convert-to-link',
        filename: a.filename,
        reason: `Exceeds ${SEND_LIMIT_BYTES / MB} MB send limit after encoding; sent as a secure link.`,
      };
    }
    return { kind: 'inline', filename: a.filename };
  });
}

/** Inbound enforcement: reject messages whose encoded total exceeds the receive limit. */
export function acceptsInbound(totalBytesEncoded: number): boolean {
  return totalBytesEncoded <= RECEIVE_LIMIT_BYTES;
}
