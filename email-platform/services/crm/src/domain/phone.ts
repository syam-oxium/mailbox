/**
 * SYS-CRM-001 — phone-number handling for the WhatsApp Cloud API.
 *
 * Meta addresses recipients by digits only (no `+`, spaces or dashes) and echoes inbound senders
 * back as a bare `wa_id`, so every phone that crosses the boundary is normalised through here.
 * Pure string work — no I/O, no framework imports.
 */

/** Digits-only form Meta accepts as a recipient: "+370 63949836" → "37063949836". */
export function sanitizePhoneForMeta(phone: string): string {
  return phone ? phone.replace(/\D/g, '') : '';
}

/** Canonical comparison key for a phone written in any format. Same rule as `sanitizePhoneForMeta`. */
export function normalizePhone(phone: string): string {
  return sanitizePhoneForMeta(phone);
}

/**
 * True when two phones denote the same subscriber. Exact match on the normalised digits, else the
 * last 8 digits — many countries carry a domestic trunk `0` that international format drops, and a
 * contact saved as "370063949836" must still match the "37063949836" Meta reports.
 */
export function phonesMatch(a: string, b: string): boolean {
  const left = normalizePhone(a);
  const right = normalizePhone(b);
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.length >= 8 && right.length >= 8) return left.slice(-8) === right.slice(-8);
  return false;
}

/**
 * True when a human-entered phone can be dialled: 7–15 digits starting with a non-zero once the
 * formatting is stripped. Validating the NORMALISED digits, not the raw string, is deliberate —
 * agents type "+1 415 555 0100" and a strict E.164 pattern would reject a perfectly good number.
 */
export function isDialablePhone(phone: string): boolean {
  return /^[1-9]\d{6,14}$/.test(normalizePhone(phone));
}

/** Display form for a normalised number: "37063949836" → "+37063949836". */
export function formatPhone(phone: string): string {
  const digits = normalizePhone(phone);
  return digits ? `+${digits}` : '';
}
