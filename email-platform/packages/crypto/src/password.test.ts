import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from './password';

describe('password hashing (scrypt)', () => {
  it('verifies a correct password', () => {
    const stored = hashPassword('correct horse battery staple');
    expect(verifyPassword('correct horse battery staple', stored)).toBe(true);
  });

  it('rejects a wrong password', () => {
    const stored = hashPassword('s3cret-pw');
    expect(verifyPassword('s3cret-pX', stored)).toBe(false);
    expect(verifyPassword('', stored)).toBe(false);
  });

  it('produces a unique salt per hash (same password → different encodings)', () => {
    const a = hashPassword('same');
    const b = hashPassword('same');
    expect(a).not.toBe(b);
    expect(verifyPassword('same', a)).toBe(true);
    expect(verifyPassword('same', b)).toBe(true);
  });

  it('uses the self-describing scrypt$ format', () => {
    const stored = hashPassword('x');
    expect(stored.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(stored.split('$')).toHaveLength(6);
  });

  it('rejects malformed stored values without throwing', () => {
    expect(verifyPassword('x', 'not-a-hash')).toBe(false);
    expect(verifyPassword('x', 'scrypt$bad')).toBe(false);
    expect(verifyPassword('x', '')).toBe(false);
  });

  it('rejects empty password on hash', () => {
    expect(() => hashPassword('')).toThrow();
  });
});
