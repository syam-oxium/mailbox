import {
  generateKeyPairSync,
  createSign,
  createVerify,
  createHash,
  type KeyObject,
} from 'node:crypto';

/**
 * DKIM key handling (Doc-1 CAP-AUTH / SYS-AUTH-002). We generate a 2048-bit RSA key pair, expose
 * the public key as the DNS TXT value, and sign/verify a canonicalized message hash. The full
 * RFC 6376 canonicalization is simplified here (relaxed/simple body hash) — sufficient for our
 * internal verification path; an external-grade signer is an outbound-adapter concern.
 */
export interface DkimKeyPair {
  privateKeyPem: string;
  publicKeyPem: string;
  /** The base64 SPKI body suitable for a `p=` DKIM DNS TXT record. */
  dnsPublicKey: string;
}

export function generateDkimKeyPair(modulusLength = 2048): DkimKeyPair {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength });
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const dnsPublicKey = publicKeyPem
    .replace(/-----BEGIN PUBLIC KEY-----/, '')
    .replace(/-----END PUBLIC KEY-----/, '')
    .replace(/\s+/g, '');
  return { privateKeyPem, publicKeyPem, dnsPublicKey };
}

export function dkimRecord(
  selector: string,
  domain: string,
  dnsPublicKey: string,
): {
  name: string;
  value: string;
} {
  return {
    name: `${selector}._domainkey.${domain}`,
    value: `v=DKIM1; k=rsa; p=${dnsPublicKey}`,
  };
}

export function bodyHash(body: string): string {
  return createHash('sha256').update(body, 'utf8').digest('base64');
}

export function signMessage(privateKeyPem: string, canonical: string): string {
  const signer = createSign('RSA-SHA256');
  signer.update(canonical, 'utf8');
  signer.end();
  return signer.sign(privateKeyPem, 'base64');
}

export function verifyMessage(
  publicKey: string | KeyObject,
  canonical: string,
  signatureBase64: string,
): boolean {
  const verifier = createVerify('RSA-SHA256');
  verifier.update(canonical, 'utf8');
  verifier.end();
  const key =
    typeof publicKey === 'string' && !publicKey.includes('BEGIN')
      ? `-----BEGIN PUBLIC KEY-----\n${publicKey}\n-----END PUBLIC KEY-----`
      : publicKey;
  return verifier.verify(key, signatureBase64, 'base64');
}
