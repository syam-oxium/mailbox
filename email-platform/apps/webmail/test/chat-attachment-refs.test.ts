import { describe, it, expect } from 'vitest';
import { buildAttachments } from '@app/lib/chat-attachment-refs';
import { signUploadToken } from '@app/lib/chat-upload-token';

const NOW = 1_000_000;
const AT = NOW + 1000; // "at send time" — within the token TTL
const mint = () => 'att_fixed';

/** A valid token for conversation c1 uploaded by a@x.com, with per-test claim overrides. */
function token(over: Partial<Record<string, unknown>> = {}): string {
  return signUploadToken(
    {
      storageKey: 'att_blob',
      conversationId: 'c1',
      uploader: 'a@x.com',
      filename: 'f.png',
      contentType: 'image/png',
      size: 10,
      ...over,
    } as never,
    NOW,
  );
}

describe('buildAttachments (send-boundary validation)', () => {
  it('sources every stored field from the SIGNED token, not client JSON', () => {
    const [a] = buildAttachments(
      'c1',
      'A@x.com',
      [{ token: token(), width: 100, height: 50 }],
      AT,
      mint,
    );
    expect(a).toMatchObject({
      id: 'att_fixed',
      storageKey: 'att_blob',
      contentType: 'image/png',
      size: 10,
      kind: 'image',
      width: 100,
      height: 50,
    });
  });

  it('rejects a token bound to a different conversation (no cross-conversation reuse)', () => {
    expect(() => buildAttachments('OTHER', 'a@x.com', [{ token: token() }], AT, mint)).toThrow(
      /conversation/,
    );
  });

  it('rejects a token whose uploader is not the sender (closes the confused deputy)', () => {
    expect(() =>
      buildAttachments('c1', 'someoneelse@x.com', [{ token: token() }], AT, mint),
    ).toThrow(/conversation/);
  });

  it('rejects an expired token', () => {
    expect(() =>
      buildAttachments('c1', 'a@x.com', [{ token: token() }], NOW + 31 * 60 * 1000, mint),
    ).toThrow(/expired/);
  });

  it('rejects a forged raw token that was never signed', () => {
    expect(() =>
      buildAttachments('c1', 'a@x.com', [{ token: 'not.a.real.token' }], AT, mint),
    ).toThrow(/expired|Malformed/);
  });

  it('enforces the per-message count cap', () => {
    const many = Array.from({ length: 11 }, () => ({ token: token() }));
    expect(() => buildAttachments('c1', 'a@x.com', many, AT, mint)).toThrow(
      /attachments per message/,
    );
  });

  it('honors a voice hint only over an audio blob, and clamps the waveform + duration', () => {
    const [voice] = buildAttachments(
      'c1',
      'a@x.com',
      [
        {
          token: token({ contentType: 'audio/webm' }),
          kind: 'voice',
          waveform: [2, -1, 0.5, ...Array(100).fill(0.2)],
          durationMs: 3000,
        },
      ],
      AT,
      mint,
    );
    expect(voice.kind).toBe('voice');
    expect(voice.waveform?.length).toBeLessThanOrEqual(64);
    expect(Math.max(...(voice.waveform ?? []))).toBeLessThanOrEqual(1);
    expect(Math.min(...(voice.waveform ?? []))).toBeGreaterThanOrEqual(0);
    expect(voice.durationMs).toBe(3000);
    // A 'voice' hint over an image is ignored — kind stays the content-type-derived 'image'.
    const [img] = buildAttachments('c1', 'a@x.com', [{ token: token(), kind: 'voice' }], AT, mint);
    expect(img.kind).toBe('image');
  });

  it('drops non-positive presentational dimensions (untrusted hints)', () => {
    const [a] = buildAttachments(
      'c1',
      'a@x.com',
      [{ token: token(), width: -5, height: 0 }],
      AT,
      mint,
    );
    expect(a.width).toBeUndefined();
    expect(a.height).toBeUndefined();
  });

  it('returns [] for no refs', () => {
    expect(buildAttachments('c1', 'a@x.com', undefined, AT, mint)).toEqual([]);
    expect(buildAttachments('c1', 'a@x.com', [], AT, mint)).toEqual([]);
  });
});
