import type { StoredMessage } from './message';

/** Search with operators (Doc-1 SYS-MBX-005): from:, to:, subject:, label:, is:unread/starred,
 * has:attachment, plus free-text over subject/body/snippet. */
export interface ParsedQuery {
  text: string[];
  from?: string;
  to?: string;
  subject?: string;
  label?: string;
  is?: 'unread' | 'read' | 'starred';
  hasAttachment?: boolean;
}

export function parseQuery(q: string): ParsedQuery {
  const parsed: ParsedQuery = { text: [] };
  for (const token of q.split(/\s+/).filter(Boolean)) {
    const m = /^(\w+):(.+)$/.exec(token);
    if (!m) {
      parsed.text.push(token.toLowerCase());
      continue;
    }
    const [, key, value] = m;
    switch (key) {
      case 'from':
        parsed.from = value!.toLowerCase();
        break;
      case 'to':
        parsed.to = value!.toLowerCase();
        break;
      case 'subject':
        parsed.subject = value!.toLowerCase();
        break;
      case 'label':
        parsed.label = value!;
        break;
      case 'is':
        if (value === 'unread' || value === 'read' || value === 'starred') parsed.is = value;
        break;
      case 'has':
        if (value === 'attachment') parsed.hasAttachment = true;
        break;
      default:
        parsed.text.push(token.toLowerCase());
    }
  }
  return parsed;
}

export function matchesQuery(
  msg: StoredMessage,
  q: ParsedQuery,
  opts: { labelName?: (id: string) => string | undefined; hasAttachment?: boolean } = {},
): boolean {
  if (q.from && !msg.from.toLowerCase().includes(q.from)) return false;
  if (q.to && !msg.to.some((t) => t.toLowerCase().includes(q.to!))) return false;
  if (q.subject && !msg.subject.toLowerCase().includes(q.subject)) return false;
  if (q.is === 'unread' && msg.read) return false;
  if (q.is === 'read' && !msg.read) return false;
  if (q.is === 'starred' && !msg.starred) return false;
  if (q.hasAttachment && !opts.hasAttachment) return false;
  if (q.label) {
    const names = msg.labelIds.map((id) => opts.labelName?.(id) ?? id);
    if (!names.some((n) => n.toLowerCase() === q.label!.toLowerCase())) return false;
  }
  if (q.text.length) {
    const hay = `${msg.subject} ${msg.snippet} ${msg.body}`.toLowerCase();
    if (!q.text.every((t) => hay.includes(t))) return false;
  }
  return true;
}
