import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Constant-time capability-token comparison (same rationale as the chat upload token's
 * timingSafeEqual): hashing first gives equal-length buffers, so neither length nor prefix
 * mismatches leak a timing signal.
 */
export function tokenEquals(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}
