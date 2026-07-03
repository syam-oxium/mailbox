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

export interface MailboxSettings {
  signatureHtml: string;
  vacation: VacationResponder;
  autoForward: AutoForward;
  theme: 'system' | 'light' | 'dark';
  locale: string;
  keyboardShortcuts: boolean;
}

export const DEFAULT_SETTINGS: MailboxSettings = {
  signatureHtml: '',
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
