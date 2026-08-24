import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from './password';

describe('password hashing (scrypt)', () => {
  it('verifies a correct password', async () => {
    const stored = await hashPassword('correct horse battery staple');
    expect(await verifyPassword('correct horse battery staple', stored)).toBe(true);
  });

  it('rejects a wrong password', async () => {
    const stored = await hashPassword('s3cret-pw');
    expect(await verifyPassword('s3cret-pX', stored)).toBe(false);
    expect(await verifyPassword('', stored)).toBe(false);
  });

  it('produces a unique salt per hash (same password → different encodings)', async () => {
    const a = await hashPassword('same');
    const b = await hashPassword('same');
    expect(a).not.toBe(b);
    expect(await verifyPassword('same', a)).toBe(true);
    expect(await verifyPassword('same', b)).toBe(true);
  });

  it('uses the self-describing scrypt$ format', async () => {
    const stored = await hashPassword('x');
    expect(stored.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(stored.split('$')).toHaveLength(6);
  });

  it('rejects malformed stored values without throwing', async () => {
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$bad')).toBe(false);
    expect(await verifyPassword('x', '')).toBe(false);
  });

  it('rejects empty password on hash', async () => {
    await expect(hashPassword('')).rejects.toThrow();
  });
});

describe('backward compatibility with hashes written by the old synchronous scrypt', () => {
  // Produced by the previous `scryptSync` implementation with the SAME parameters. Every password
  // already stored in production looks like this, so if the async KDF could not verify it, the
  // change would lock every existing user out at login. Pinned as a literal on purpose.
  const LEGACY =
    'scrypt$16384$8$1$ASNFZ4mrze8BI0VniavN7w==$X5Vv0G6wKbemjBsSLatGXm+bsxe1sQFKIDNdm83Etxf0S6nPq/GTsVTCZF0VNRE05uZyvqveRJDnu2fv9GjPlw==';

  it('verifies a hash written before the async change', async () => {
    expect(await verifyPassword('Correct-Horse-9', LEGACY)).toBe(true);
  });

  it('still rejects the wrong password against a legacy hash', async () => {
    expect(await verifyPassword('Correct-Horse-8', LEGACY)).toBe(false);
    expect(await verifyPassword('', LEGACY)).toBe(false);
  });

  it('a freshly written hash uses the same self-describing format', async () => {
    expect(await hashPassword('anything')).toMatch(/^scrypt\$16384\$8\$1\$/);
  });
});
