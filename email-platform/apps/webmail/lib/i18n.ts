/**
 * Lightweight i18n (Doc-2 UI-I18N-001/002/003/004).
 * - Strings are externalised as keyed messages with named placeholders (no concatenated sentences
 *   that break translation).
 * - Direction is derived per locale for RTL support (used with logical CSS properties).
 * - Dates/numbers are localised through Intl.
 * - A pseudo-locale expands text ~40% to surface clipping in layout tests (text-expansion tolerance).
 */

export type MessageKey =
  'compose' | 'reply' | 'inbox' | 'search.placeholder' | 'queue.count' | 'send.confirm';

export type Messages = Record<MessageKey, string>;

export const en: Messages = {
  compose: 'Compose',
  reply: 'Reply',
  inbox: 'Inbox',
  'search.placeholder': 'Search mail',
  'queue.count': '{count} conversations',
  'send.confirm': 'Send message to {recipient}?',
};

export const RTL_LOCALES = ['ar', 'he', 'fa', 'ur'];

export function localeDirection(locale: string): 'ltr' | 'rtl' {
  const lang = locale.toLowerCase().split('-')[0];
  return RTL_LOCALES.includes(lang) ? 'rtl' : 'ltr';
}

export function translate(
  messages: Messages,
  key: MessageKey,
  vars: Record<string, string | number> = {},
): string {
  const template = messages[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_m, name: string) =>
    name in vars ? String(vars[name]) : `{${name}}`,
  );
}

/** Pseudo-localisation: expands and brackets text to expose truncation/clipping (UI-I18N-004). */
export function pseudoLocalize(messages: Messages): Messages {
  const out = {} as Messages;
  for (const key of Object.keys(messages) as MessageKey[]) {
    const value = messages[key];
    // Preserve {placeholders}; pad only the surrounding literal text ~40%.
    const padded = value
      .split(/(\{\w+\})/g)
      .map((seg) =>
        /^\{\w+\}$/.test(seg) ? seg : seg + 'πππ'.repeat(Math.ceil(seg.length * 0.13)),
      )
      .join('');
    out[key] = `⟦${padded}⟧`;
  }
  return out;
}

export function formatDateTime(date: Date, locale = 'en'): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function formatNumber(value: number, locale = 'en'): string {
  return new Intl.NumberFormat(locale).format(value);
}
