import { describe, it, expect } from 'vitest';
import { signUploadToken, verifyUploadToken } from '@app/lib/chat-upload-token';

const CLAIMS = {
  storageKey: 'att_blob',
  conversationId: 'c1',
  uploader: 'a@x.com',
  filename: 'f.png',
  contentType: 'image/png',
  size: 10,
};

const TTL = 30 * 60 * 1000;

describe('chat upload token (confused-deputy guard)', () => {
  it('round-trips signed claims and stamps a 30-minute expiry', () => {
    const now = 1_000_000;
    const token = signUploadToken(CLAIMS, now);
    const got = verifyUploadToken(token, now + 1000);
    expect(got).toMatchObject(CLAIMS);
    expect(got?.exp).toBe(now + TTL);
  });

  it('rejects a body tampered to name a different blob (signature no longer matches)', () => {
    const now = 1000;
    const token = signUploadToken(CLAIMS, now);
    const sig = token.slice(token.indexOf('.') + 1);
    const forgedBody = Buffer.from(
      JSON.stringify({ ...CLAIMS, storageKey: 'att_evil', exp: now + TTL }),
    ).toString('base64url');
    expect(verifyUploadToken(`${forgedBody}.${sig}`, now + 1000)).toBeNull();
  });

  it('rejects an expired token', () => {
    const now = 1000;
    const token = signUploadToken(CLAIMS, now);
    expect(verifyUploadToken(token, now + TTL + 1)).toBeNull();
  });

  it('rejects malformed tokens', () => {
    expect(verifyUploadToken('', 0)).toBeNull();
    expect(verifyUploadToken('nodot', 0)).toBeNull();
    expect(verifyUploadToken('body.', 0)).toBeNull();
    expect(verifyUploadToken('.sig', 0)).toBeNull();
  });
});
