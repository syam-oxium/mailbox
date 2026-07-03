import { bodyHash, signMessage, verifyMessage } from '@email-platform/crypto';

/**
 * DKIM signing/verification (Doc-1 SYS-AUTH-002). Relaxed-ish canonicalization over a chosen header
 * set plus a simple body hash. Adequate for the platform's internal auth path; an external-grade
 * signer is an adapter swap.
 */
export interface DkimSignParams {
  privateKeyPem: string;
  selector: string;
  domain: string;
  headers: Record<string, string>;
  signedHeaders: string[];
  body: string;
}

function canonicalizeHeaders(headers: Record<string, string>, order: string[]): string {
  const byLower = new Map<string, string>();
  for (const [k, v] of Object.entries(headers)) byLower.set(k.toLowerCase(), v);
  return order
    .map(
      (h) =>
        `${h.toLowerCase()}:${(byLower.get(h.toLowerCase()) ?? '').trim().replace(/\s+/g, ' ')}`,
    )
    .join('\n');
}

export function buildDkimSignature(params: DkimSignParams): string {
  const bh = bodyHash(params.body);
  const h = params.signedHeaders.map((s) => s.toLowerCase()).join(':');
  const tags = [
    'v=1',
    'a=rsa-sha256',
    'c=relaxed/relaxed',
    `d=${params.domain}`,
    `s=${params.selector}`,
    `h=${h}`,
    `bh=${bh}`,
  ].join('; ');
  const canonical = `${canonicalizeHeaders(params.headers, params.signedHeaders)}\ndkim-signature:${tags}; b=`;
  const b = signMessage(params.privateKeyPem, canonical);
  return `${tags}; b=${b}`;
}

export function parseDkimSignature(value: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of value.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

export type DkimResult = 'pass' | 'fail' | 'none';

export function verifyDkim(
  signatureValue: string | undefined,
  headers: Record<string, string>,
  body: string,
  dnsPublicKey: string | undefined,
): { result: DkimResult; domain?: string } {
  if (!signatureValue) return { result: 'none' };
  const tags = parseDkimSignature(signatureValue);
  const domain = tags.d;
  if (!dnsPublicKey || !tags.b || !tags.h || !domain) return { result: 'fail', domain };

  if (tags.bh && tags.bh !== bodyHash(body)) return { result: 'fail', domain };

  const signedHeaders = tags.h.split(':');
  const tagsNoB = signatureValue.replace(/b=[^;]*/, 'b=').trim();
  const canonical = `${canonicalizeHeaders(headers, signedHeaders)}\ndkim-signature:${tagsNoB}`;
  const ok = verifyMessage(dnsPublicKey, canonical, tags.b);
  return { result: ok ? 'pass' : 'fail', domain };
}
