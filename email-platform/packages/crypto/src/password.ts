import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * Password hashing with scrypt (memory-hard, in Node core — no native deps). The encoded string is
 * self-describing so parameters can evolve without breaking existing hashes:
 *
 *   scrypt$<N>$<r>$<p>$<salt-b64>$<hash-b64>
 *
 * Verification is constant-time. Used for real (non-demo) account login.
 */

const N = 16384; // CPU/memory cost (2^14)
const R = 8; // block size
const P = 1; // parallelization
const KEYLEN = 64;
const MAXMEM = 64 * 1024 * 1024; // 128*N*r ≈ 16MB; give headroom

export function hashPassword(password: string): string {
  if (!password) throw new Error('password must not be empty');
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, nStr, rStr, pStr, saltB64, hashB64] = parts;
  const n = Number(nStr);
  const r = Number(rStr);
  const p = Number(pStr);
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
  const salt = Buffer.from(saltB64 ?? '', 'base64');
  const expected = Buffer.from(hashB64 ?? '', 'base64');
  if (salt.length === 0 || expected.length === 0) return false;
  let derived: Buffer;
  try {
    derived = scryptSync(password, salt, expected.length, { N: n, r, p, maxmem: MAXMEM });
  } catch {
    return false;
  }
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}
