'use client';

import { useMemo, useState } from 'react';
import { cn, sanitizeEmailHtml } from '@email-platform/ui';
import { MoreHorizontal } from 'lucide-react';

/**
 * A single message body with Gmail-style collapsible quoted history (Doc-2 UI-THREAD).
 *
 * The sanitised HTML is split into a `lead` (the new content) and `quoted` (the reply history).
 * When `collapseQuotes` is true and quoted content exists, the quoted block is hidden behind a
 * "•••" capsule toggle. When false, lead + quoted render together (the original plain behaviour).
 */
export interface MessageBodyProps {
  html: string;
  className?: string;
  collapseQuotes: boolean;
}

/** Regexes that mark the start of a quoted reply history when a node's text matches. */
const QUOTE_TEXT_PATTERNS: RegExp[] = [
  /^\s*On\b.+\bwrote:\s*$/i, // "On <date>, <person> wrote:"
  /^-{2,}\s*Original Message\s*-{2,}/i, // "----- Original Message -----"
  /^\s*From:.*/i, // Outlook forwarded header
  /^_{5,}$/, // Outlook underscore divider
];

function isQuoteBoundary(node: Element): boolean {
  const tag = node.tagName?.toLowerCase();
  if (tag === 'blockquote') return true;

  const cls = node.getAttribute?.('class') ?? '';
  if (cls.includes('gmail_quote') || cls.includes('gmail_attr')) return true;

  const text = (node.textContent ?? '').trim();
  if (!text) return false;
  return QUOTE_TEXT_PATTERNS.some((re) => re.test(text));
}

interface SplitResult {
  lead: string;
  quoted: string;
}

/**
 * Split sanitised HTML into { lead, quoted } by finding the first top-level node that begins the
 * quoted reply history. If no boundary is found, `quoted` is empty. Guards against pathological
 * input where the boundary is the very first node (treats everything as lead so nothing is hidden
 * unexpectedly).
 */
function splitQuotedHtml(clean: string): SplitResult {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return { lead: clean, quoted: '' };
  }

  const doc = new DOMParser().parseFromString(clean, 'text/html');
  const children = Array.from(doc.body.children);

  let boundary = -1;
  for (let i = 0; i < children.length; i += 1) {
    if (isQuoteBoundary(children[i]!)) {
      boundary = i;
      break;
    }
  }

  if (boundary <= 0) {
    // No boundary, or the boundary is the first node: render everything as lead.
    return { lead: clean, quoted: '' };
  }

  const leadWrap = doc.createElement('div');
  const quotedWrap = doc.createElement('div');
  children.forEach((child, i) => {
    (i < boundary ? leadWrap : quotedWrap).appendChild(child.cloneNode(true));
  });

  return { lead: leadWrap.innerHTML, quoted: quotedWrap.innerHTML };
}

export function MessageBody({ html, className, collapseQuotes }: MessageBodyProps) {
  const [expanded, setExpanded] = useState(false);

  const clean = useMemo(() => sanitizeEmailHtml(html), [html]);
  const { lead, quoted } = useMemo(() => splitQuotedHtml(clean), [clean]);

  const hasQuoted = quoted.trim().length > 0;

  // Plain behaviour: lead + quoted rendered together, no capsule.
  if (!collapseQuotes || !hasQuoted) {
    const full = hasQuoted ? `${lead}${quoted}` : lead;
    return (
      <div
        className={className}
        // Sanitised above; inline render keeps reading order for assistive tech.
        dangerouslySetInnerHTML={{ __html: full }}
      />
    );
  }

  return (
    <div className={className}>
      <div
        // Sanitised above; inline render keeps reading order for assistive tech.
        dangerouslySetInnerHTML={{ __html: lead }}
      />
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-label={expanded ? 'Hide trimmed content' : 'Show trimmed content'}
        title={expanded ? 'Hide trimmed content' : 'Show trimmed content'}
        className="mt-2 inline-flex items-center rounded-full border border-border bg-secondary px-2 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>
      {expanded && (
        <div
          className={cn(
            'mt-2 rounded-lg border-l-2 border-border bg-secondary/30 pl-3 pr-3 py-3 text-muted-foreground',
          )}
          // Sanitised above; inline render keeps reading order for assistive tech.
          dangerouslySetInnerHTML={{ __html: quoted }}
        />
      )}
    </div>
  );
}
