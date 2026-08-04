/**
 * Meeting join-code + guest-id generation — the only randomness for standalone meetings, isolated in
 * the adapter layer (like `ticket-crypto.ts`) so the meeting DOMAIN stays pure. Codes follow the
 * familiar Meet shape `xxx-yyyy-zzz` (lowercase a–z, 10 letters ≈ 26^10 ≈ 1.4 × 10^14 combinations)
 * and are generated with crypto-grade randomness — the code is the shareable-link credential, so it
 * must not be predictable from earlier codes.
 */
import { randomInt } from 'node:crypto';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
/** Meet-style group lengths: `xxx-yyyy-zzz`. Must stay in sync with `MEETING_CODE_RE`. */
const CODE_GROUPS = [3, 4, 3] as const;

function randomLetters(count: number): string {
  let out = '';
  for (let i = 0; i < count; i += 1) out += LETTERS[randomInt(LETTERS.length)];
  return out;
}

/** A fresh random meeting code, `xxx-yyyy-zzz`. Uniqueness is enforced by the caller's repo check. */
export function generateMeetingCode(): string {
  return CODE_GROUPS.map((len) => randomLetters(len)).join('-');
}

/** A fresh random guest-id fragment for `buildGuestEmail` (8 lowercase letters). */
export function generateGuestId(): string {
  return randomLetters(8);
}
