/**
 * Presentation helpers shared by the conversation list and reading pane. Time labels are normally
 * computed once (on the server) and passed to client components as plain strings, but some client
 * components also call these helpers directly during render (e.g. as a fallback). To guarantee the
 * server and client produce byte-identical text — and therefore never trip a React hydration
 * mismatch — every time/date label is formatted with an explicit locale and hour cycle rather than
 * relying on the runtime default, which differs between the Node server and the browser.
 */

/**
 * Fixed locale + hour cycle for all user-facing time/date labels. `undefined` (the runtime default)
 * resolves to different locales/hour cycles on the Node server vs. the browser, so a value like
 * 13:57 renders as "1:57 PM" on one and "13:57" on the other — a hydration mismatch. Pinning the
 * locale keeps the output deterministic everywhere.
 */
export const TIME_LOCALE = 'en-US';

const AVATAR_CLASSES = [
  'bg-chart-1/30 text-foreground',
  'bg-chart-2/30 text-foreground',
  'bg-chart-3/30 text-foreground',
  'bg-chart-4/30 text-foreground',
  'bg-chart-5/30 text-foreground',
] as const;

/** Deterministic warm-pastel avatar tint from any seed (sender). */
export function avatarClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_CLASSES[hash % AVATAR_CLASSES.length]!;
}

/** A friendly display name derived from an email address (or pass-through for plain names). */
export function displayName(from: string): string {
  const trimmed = from.trim();
  const local = trimmed.includes('@') ? trimmed.split('@')[0]! : trimmed;
  const words = local.split(/[.\-_+]+/).filter(Boolean);
  if (words.length === 0) return trimmed;
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** 1–2 letter initials for an avatar fallback. */
export function initials(from: string): string {
  const name = displayName(from);
  const parts = name.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : name.slice(0, 2);
  return letters.toUpperCase();
}

/** Strip HTML tags + decode a few common entities so list snippets show clean preview text. */
export function stripHtml(s: string): string {
  return s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Human-readable byte size, e.g. 2048 → "2 KB". */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = n / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = value < 10 && value % 1 !== 0 ? value.toFixed(1) : String(Math.round(value));
  return `${rounded} ${units[unit]}`;
}

/** Short list-time label: time-of-day if today, day+month this year, else day+month+year. */
export function formatListTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString(TIME_LOCALE, { hour: 'numeric', minute: '2-digit', hour12: true });
  }
  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleDateString(TIME_LOCALE, { day: 'numeric', month: 'short' });
  }
  return d.toLocaleDateString(TIME_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Relative date bucket for grouping the conversation list (Notion-style headers). */
export function dateGroup(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Earlier';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 24 * 60 * 60 * 1000;
  const t = d.getTime();
  if (t >= startOfToday) return 'Today';
  if (t >= startOfToday - day) return 'Yesterday';
  if (t >= startOfToday - 7 * day) return 'This week';
  if (t >= startOfToday - 30 * day) return 'This month';
  return 'Earlier';
}

/** Full, human-readable timestamp for the reading pane. */
export function formatFullTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(TIME_LOCALE, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * The URL that opens a mail thread.
 *
 * A threadId is a bare RFC 5322 Message-ID (`resolveThreadId` falls back to the header, brackets
 * already stripped), so it can legally contain `/`, `%`, `#` and `?`. The route is
 * `/mail/thread/[id]`, which matches a SINGLE path segment (`[^/]+?`) — interpolating such an id
 * raw yields two segments and a 404, which is exactly what a notification click used to hit.
 * Percent-encoding keeps it one segment, and Next decodes route params, so it round-trips exactly.
 */
export function threadHref(threadId: string): string {
  return `/mail/thread/${encodeURIComponent(threadId)}`;
}
