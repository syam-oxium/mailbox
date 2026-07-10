import { createHash, createSign, createVerify, generateKeyPairSync } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { Seal, Sealer } from '../../ports/outbound/repositories';

const ALGORITHM = 'RSA-SHA256';

interface SealKey {
  privateKeyPem: string;
  publicKeyPem: string;
  createdAt: string;
}

function generateKey(): SealKey {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    privateKeyPem: privateKey,
    publicKeyPem: publicKey,
    createdAt: new Date().toISOString(),
  };
}

function sealWith(key: SealKey, sha256Hex: string): Seal {
  const signer = createSign(ALGORITHM);
  signer.update(sha256Hex);
  return {
    algorithm: ALGORITHM,
    signature: signer.sign(key.privateKeyPem).toString('base64'),
    publicKeyPem: key.publicKeyPem,
  };
}

/** Anyone holding the sealed PDF + the stored seal can prove the bytes are untouched. */
export function verifySeal(seal: Seal, sha256Hex: string): boolean {
  const verifier = createVerify(seal.algorithm);
  verifier.update(sha256Hex);
  return verifier.verify(seal.publicKeyPem, Buffer.from(seal.signature, 'base64'));
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Ephemeral platform key (tests/demo) — sealing works, but a restart mints a new key. */
export class InMemorySealer implements Sealer {
  private key: SealKey | null = null;
  async seal(hash: string): Promise<Seal> {
    this.key = this.key ?? generateKey();
    return sealWith(this.key, hash);
  }
}

/**
 * Platform sealing key persisted at <dir>/seal-key.json (0600, atomic write), generated on first
 * use. One key per deployment: every completed envelope's tamper-evidence chains to it, so treat
 * the file like a credential (it lives beside the identity stores on /data).
 */
export class FileRsaSealer implements Sealer {
  private cached: SealKey | null = null;
  constructor(private readonly dir: string) {}

  async seal(hash: string): Promise<Seal> {
    return sealWith(await this.loadKey(), hash);
  }

  private async loadKey(): Promise<SealKey> {
    if (this.cached) return this.cached;
    const path = join(this.dir, 'seal-key.json');
    try {
      this.cached = JSON.parse(await fs.readFile(path, 'utf8')) as SealKey;
      return this.cached;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
    }
    const key = generateKey();
    await fs.mkdir(this.dir, { recursive: true });
    const tmp = `${path}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(key, null, 2), { mode: 0o600 });
    await fs.rename(tmp, path);
    this.cached = key;
    return key;
  }
}
