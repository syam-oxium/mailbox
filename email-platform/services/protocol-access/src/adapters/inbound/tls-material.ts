import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { createSecureContext } from 'node:tls';
import { promisify } from 'node:util';
import type { TlsMaterial } from './pop3-server';

const execFileAsync = promisify(execFile);

export interface TlsEnv {
  PROTOCOL_TLS_KEY?: string;
  PROTOCOL_TLS_CERT?: string;
  PROTOCOL_TLS_CADDY_DIR?: string;
  PROTOCOL_TLS_HOST?: string;
  MAIL_CLIENT_HOSTNAME?: string;
}

export interface LoadedTls {
  material: TlsMaterial;
  /** Where the material came from, for the startup log. */
  source: string;
}

async function readPair(keyPath: string, certPath: string): Promise<TlsMaterial | null> {
  try {
    const [key, cert] = await Promise.all([fs.readFile(keyPath), fs.readFile(certPath)]);
    // A renewal may be mid-write (key and cert files are not swapped atomically as a pair) —
    // feeding a mismatched/truncated pair to setSecureContext would throw inside the listener.
    // Prove the pair loads as a secure context before anyone uses it; a bad read is "not ready
    // yet" and the next poll picks up the settled files.
    createSecureContext({ key, cert });
    return { key, cert };
  } catch {
    return null;
  }
}

/**
 * Resolve TLS material for the client-facing listeners:
 *  1. Explicit PROTOCOL_TLS_KEY/PROTOCOL_TLS_CERT file paths.
 *  2. Caddy's ACME storage (PROTOCOL_TLS_CADDY_DIR, the `.../caddy/certificates` root mounted
 *     read-only from the caddy_data volume): `<dir>/<issuer>/<host>/<host>.{key,crt}` — the issuer
 *     directory is scanned because Caddy may use Let's Encrypt or its ZeroSSL fallback. The host is
 *     PROTOCOL_TLS_HOST, defaulting to MAIL_CLIENT_HOSTNAME (the hostname users type into their
 *     mail app; Caddy obtains + renews its certificate via the site block added for it).
 * Returns null when nothing is available yet — the caller decides whether to wait (Caddy may still
 * be obtaining the first certificate) or fall back.
 */
export async function loadTlsMaterial(env: TlsEnv): Promise<LoadedTls | null> {
  const keyPath = env.PROTOCOL_TLS_KEY?.trim();
  const certPath = env.PROTOCOL_TLS_CERT?.trim();
  if (keyPath && certPath) {
    const material = await readPair(keyPath, certPath);
    return material ? { material, source: `files ${certPath}` } : null;
  }

  const caddyDir = env.PROTOCOL_TLS_CADDY_DIR?.trim();
  const host = (env.PROTOCOL_TLS_HOST ?? env.MAIL_CLIENT_HOSTNAME)?.trim().toLowerCase();
  if (caddyDir && host) {
    let issuers: string[] = [];
    try {
      issuers = await fs.readdir(caddyDir);
    } catch {
      return null;
    }
    for (const issuer of issuers) {
      const base = join(caddyDir, issuer, host);
      const material = await readPair(join(base, `${host}.key`), join(base, `${host}.crt`));
      if (material) return { material, source: `caddy ${issuer}/${host}` };
    }
  }
  return null;
}

/**
 * Poll for renewed material (Caddy rotates certificates roughly every 60 days) and hand changes to
 * the listeners' in-place `updateTls`/`updateSecureContext`. The interval is unref'd so it never
 * keeps a shutting-down process alive.
 */
export function watchTlsMaterial(
  env: TlsEnv,
  current: LoadedTls,
  intervalMs: number,
  onChange: (next: LoadedTls) => void,
): NodeJS.Timeout {
  let lastCert = Buffer.from(current.material.cert);
  const timer = setInterval(() => {
    void loadTlsMaterial(env)
      .then((next) => {
        if (!next) return;
        const nextCert = Buffer.from(next.material.cert);
        if (!nextCert.equals(lastCert)) {
          lastCert = nextCert;
          onChange(next);
        }
      })
      // A failed poll (or a throwing onChange) must never surface as an unhandled rejection —
      // the listeners keep serving the previous certificate and the next poll retries.
      .catch(() => undefined);
  }, intervalMs);
  timer.unref();
  return timer;
}

/**
 * Dev/test helper: generate (once) and load a self-signed localhost certificate via the openssl
 * CLI. NEVER used in production — real deployments get the Caddy-managed certificate. Kept as an
 * on-demand generation rather than a committed PEM so no private key ever lives in the repo.
 */
export async function ensureSelfSignedCert(dir: string): Promise<LoadedTls> {
  const keyPath = join(dir, 'dev-key.pem');
  const certPath = join(dir, 'dev-cert.pem');
  const existing = await readPair(keyPath, certPath);
  if (existing) return { material: existing, source: `self-signed ${certPath}` };
  await fs.mkdir(dir, { recursive: true });
  await execFileAsync('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    keyPath,
    '-out',
    certPath,
    '-days',
    '3650',
    '-subj',
    '/CN=localhost',
    '-addext',
    'subjectAltName=DNS:localhost,IP:127.0.0.1',
  ]);
  const material = await readPair(keyPath, certPath);
  if (!material) throw new Error('openssl reported success but the key/cert pair is unreadable');
  return { material, source: `self-signed ${certPath} (generated)` };
}
