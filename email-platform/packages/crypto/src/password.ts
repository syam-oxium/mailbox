import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

/**
 * Password hashing with scrypt (memory-hard, in Node core — no native deps). The encoded string is
 * self-describing so parameters can evolve without breaking existing hashes:
 *
 *   scrypt$<N>$<r>$<p>$<salt-b64>$<hash-b64>
 *
 * Verification is constant-time.
 *
 * ASYNC ON PURPOSE. scrypt is deliberately expensive (~45ms on a dev Mac, several times that on a
 * shared vCPU), and `scryptSync` burns that entirely on the main thread — freezing the event loop,
 * so EVERY concurrent request stalls behind a single login, not just the one being authenticated.
 * Measured before this change: five concurrent verifies froze the loop for 222ms in one block.
 * Node's async scrypt runs on the libuv threadpool instead, so the loop keeps serving requests and
 * concurrent hashes genuinely run in parallel across threads. The cost parameters are UNCHANGED —
 * this is purely about where the work happens, never about making hashing cheaper.
 */

const N = 16384; // CPU/memory cost (2^14)
const R = 8; // block size
const P = 1; // parallelization
const KEYLEN = 64;
const MAXMEM = 64 * 1024 * 1024; // 128*N*r ≈ 16MB; give headroom

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  if (!password) throw new Error('password must not be empty');
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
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
    derived = await scrypt(password, salt, expected.length, { N: n, r, p, maxmem: MAXMEM });
  } catch {
    return false;
  }
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}
