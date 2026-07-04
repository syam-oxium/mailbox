/** Personalization (Doc-1 SYS-MBX-007): signatures, vacation responder, auto-forward, theme,
 * locale, keyboard shortcuts. */
export interface VacationResponder {
  enabled: boolean;
  subject: string;
  message: string;
  start?: string;
  end?: string;
}

export interface AutoForward {
  enabled: boolean;
  to?: string;
  keepCopy: boolean;
}

/**
 * A named, reusable email signature (SYS-MBX-007). `fromAddresses` associates the signature with one
 * or more sending identities so a compose from that address can auto-select it; an empty list means
 * the signature is not address-scoped and is only used when it is the account default.
 */
export interface Signature {
  id: string;
  name: string;
  html: string;
  fromAddresses: string[];
}

export interface MailboxSettings {
  /** Legacy single signature, kept for back-compat; superseded by `signatures`. */
  signatureHtml: string;
  signatures: Signature[];
  defaultSignatureId: string | null;
  vacation: VacationResponder;
  autoForward: AutoForward;
  theme: 'system' | 'light' | 'dark';
  locale: string;
  keyboardShortcuts: boolean;
}

export const DEFAULT_SETTINGS: MailboxSettings = {
  signatureHtml: '',
  signatures: [],
  defaultSignatureId: null,
  vacation: { enabled: false, subject: '', message: '' },
  autoForward: { enabled: false, keepCopy: true },
  theme: 'system',
  locale: 'en-US',
  keyboardShortcuts: true,
};

/** Whether the vacation responder is active at a given instant. */
export function vacationActive(v: VacationResponder, now: Date): boolean {
  if (!v.enabled) return false;
  const t = now.getTime();
  if (v.start && t < Date.parse(v.start)) return false;
  if (v.end && t > Date.parse(v.end)) return false;
  return true;
}

/**
 * Resolve which signature to apply for an outgoing message (SYS-MBX-007). Precedence:
 *   1. A managed signature whose `fromAddresses` contains `fromAddress` (address-scoped wins).
 *   2. The account `defaultSignatureId`, if it still points at an existing signature.
 *   3. A back-compat fallback: if there are no managed signatures but the legacy `signatureHtml` is
 *      non-empty, treat it as an implicit default so existing accounts keep their signature.
 * Returns `null` when nothing applies (a mailbox with no configured signature).
 *
 * Pure: no clock, id generation, or I/O — the caller supplies everything it needs.
 */
export function resolveSignature(
  settings: MailboxSettings,
  fromAddress?: string,
): Signature | null {
  const signatures = settings.signatures ?? [];

  if (fromAddress) {
    const target = fromAddress.trim().toLowerCase();
    const scoped = signatures.find((s) =>
      s.fromAddresses.some((addr) => addr.trim().toLowerCase() === target),
    );
    if (scoped) return scoped;
  }

  if (settings.defaultSignatureId) {
    const byDefault = signatures.find((s) => s.id === settings.defaultSignatureId);
    if (byDefault) return byDefault;
  }

  if (signatures.length === 0 && settings.signatureHtml.trim() !== '') {
    return {
      id: 'legacy',
      name: 'Signature',
      html: settings.signatureHtml,
      fromAddresses: [],
    };
  }

  return null;
}
