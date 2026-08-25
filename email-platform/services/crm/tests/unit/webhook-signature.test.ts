import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  verifyMetaWebhookSignature,
  verifyWebhookChallenge,
} from '../../src/adapters/outbound/webhook-signature';

const SECRET = 'app-secret';
const BODY = JSON.stringify({ entry: [] });
const VALID = `sha256=${createHmac('sha256', SECRET).update(BODY).digest('hex')}`;

describe('verifyMetaWebhookSignature', () => {
  it('accepts Meta’s own digest', () => {
    expect(
      verifyMetaWebhookSignature({ rawBody: BODY, signatureHeader: VALID, appSecret: SECRET }),
    ).toBe(true);
  });

  it('rejects a body that was tampered with', () => {
    expect(
      verifyMetaWebhookSignature({
        rawBody: `${BODY} `,
        signatureHeader: VALID,
        appSecret: SECRET,
      }),
    ).toBe(false);
  });

  it('fails closed when the app secret is not configured', () => {
    expect(
      verifyMetaWebhookSignature({ rawBody: BODY, signatureHeader: VALID, appSecret: undefined }),
    ).toBe(false);
    expect(
      verifyMetaWebhookSignature({ rawBody: BODY, signatureHeader: VALID, appSecret: '' }),
    ).toBe(false);
  });

  it('rejects a missing or malformed header', () => {
    expect(
      verifyMetaWebhookSignature({ rawBody: BODY, signatureHeader: null, appSecret: SECRET }),
    ).toBe(false);
    expect(
      verifyMetaWebhookSignature({ rawBody: BODY, signatureHeader: 'sha1=abc', appSecret: SECRET }),
    ).toBe(false);
    expect(
      verifyMetaWebhookSignature({
        rawBody: BODY,
        signatureHeader: 'sha256=short',
        appSecret: SECRET,
      }),
    ).toBe(false);
  });
});

describe('verifyWebhookChallenge', () => {
  it('accepts the matching subscribe handshake', () => {
    expect(verifyWebhookChallenge({ mode: 'subscribe', token: 'tok', expectedToken: 'tok' })).toBe(
      true,
    );
  });

  it('rejects a wrong mode, a wrong token, or an unset expectation', () => {
    expect(
      verifyWebhookChallenge({ mode: 'unsubscribe', token: 'tok', expectedToken: 'tok' }),
    ).toBe(false);
    expect(verifyWebhookChallenge({ mode: 'subscribe', token: 'nope', expectedToken: 'tok' })).toBe(
      false,
    );
    expect(
      verifyWebhookChallenge({ mode: 'subscribe', token: 'tok', expectedToken: undefined }),
    ).toBe(false);
    expect(verifyWebhookChallenge({ mode: 'subscribe', token: null, expectedToken: 'tok' })).toBe(
      false,
    );
  });
});
