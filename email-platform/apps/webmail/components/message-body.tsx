'use client';

import { useEffect, useMemo, useState } from 'react';
import { cn, sanitizeEmailHtml } from '@email-platform/ui';
import { MoreHorizontal } from 'lucide-react';

/**
 * A single message body with Gmail-style collapsible quoted history (Doc-2 UI-THREAD).
 *
 * The sanitised HTML is split into a `lead` (the new content) and `quoted` (the reply history).
 * When `collapseQuotes` is true and quoted content exists, the quoted block is hidden behind a
 * "•••" capsule toggle. When false, lead + quoted render together (the original plain behaviour).
 *
 * Detection walks the WHOLE tree (real replies nest the quote inside wrapper divs) and keys off the
 * <blockquote> element + client-agnostic header lines. It can't rely on classes: the sanitiser strips
 * `class`, so `gmail_quote`/`zmail_extra` are gone by the time we see the HTML — the surviving signals
 * are the blockquote tag and the "On … wrote:" / "---- On … wrote ----" (Zoho) header text.
 */
export interface MessageBodyProps {
  html: string;
  className?: string;
  collapseQuotes: boolean;
}

/** Header lines that begin a quoted reply/forward across clients (colon optional; Zoho wraps in dashes). */
const QUOTE_TEXT_PATTERNS: RegExp[] = [
  /^-{0,6}\s*on\b.{3,180}\bwrote\b[\s:.—-]*$/i, // "On … wrote:" and Zoho "---- On … wrote ----"
  /^-{2,}\s*original message\s*-{2,}/i, // "----- Original Message -----"
  /^-{2,}\s*forwarded message\s*-{2,}/i, // "----- Forwarded message -----"
  /^\s*from:.+\bsent:\s/i, // Outlook "From: … Sent: … To: …"
  /^_{5,}$/, // Outlook underscore divider
];

/** Left-over quote-wrapper classes, IF the sanitiser ever starts preserving class (harmless otherwise). */
const QUOTE_CLASS_RE =
  /\b(gmail_quote|gmail_attr|zmail_extra|zmail_quote|moz-cite-prefix|yahoo_quoted|protonmail_quote)\b/i;

function isQuoteBoundary(el: Element): boolean {
  if (el.tagName.toLowerCase() === 'blockquote') return true;
  const cls = el.getAttribute('class') ?? '';
  if (cls && QUOTE_CLASS_RE.test(cls)) return true;
  // A short element whose ENTIRE text is a quote header (anchored) — e.g. the "On … wrote:" line.
  const text = (el.textContent ?? '').trim();
  if (text.length > 0 && text.length <= 200 && QUOTE_TEXT_PATTERNS.some((re) => re.test(text))) {
    return true;
  }
  return false;
}

interface SplitResult {
  lead: string;
  quoted: string;
}

/**
 * Split sanitised HTML into { lead, quoted } at the first quoted-history boundary anywhere in the
 * tree. Uses a Range so a boundary nested inside wrapper divs still splits correctly. If nothing
 * meaningful precedes the boundary (the whole message is a quote), returns quoted:'' so we never hide
 * the entire body.
 */
function splitQuotedHtml(clean: string): SplitResult {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return { lead: clean, quoted: '' };
  }
  try {
    const doc = new DOMParser().parseFromString(clean, 'text/html');
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT);
    let boundary: Element | null = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (isQuoteBoundary(node as Element)) {
        boundary = node as Element;
        break;
      }
    }
    if (!boundary) return { lead: clean, quoted: '' };

    const leadRange = doc.createRange();
    leadRange.setStart(doc.body, 0);
    leadRange.setEndBefore(boundary);
    if (leadRange.toString().trim().length === 0) return { lead: clean, quoted: '' };

    const quotedRange = doc.createRange();
    quotedRange.setStartBefore(boundary);
    quotedRange.setEnd(doc.body, doc.body.childNodes.length);

    const leadDiv = doc.createElement('div');
    leadDiv.appendChild(leadRange.cloneContents());
    const quotedDiv = doc.createElement('div');
    quotedDiv.appendChild(quotedRange.cloneContents());
    return { lead: leadDiv.innerHTML, quoted: quotedDiv.innerHTML };
  } catch {
    return { lead: clean, quoted: '' };
  }
}

export function MessageBody({ html, className, collapseQuotes }: MessageBodyProps) {
  const [expanded, setExpanded] = useState(false);
  // Splitting needs the DOM (DOMParser/Range/TreeWalker). Do it AFTER mount so the server render and
  // the first client render match (no hydration mismatch), then reveal the capsule.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const clean = useMemo(() => sanitizeEmailHtml(html), [html]);
  const { lead, quoted } = useMemo(
    () => (mounted ? splitQuotedHtml(clean) : { lead: clean, quoted: '' }),
    [clean, mounted],
  );

  const hasQuoted = quoted.trim().length > 0;

  // Plain behaviour (toggle off, no quote, or pre-mount): render the whole body, no capsule.
  if (!collapseQuotes || !hasQuoted) {
    // Sanitised above; inline render keeps reading order for assistive tech.
    return <div className={className} dangerouslySetInnerHTML={{ __html: clean }} />;
  }

  return (
    <div className={className}>
      {/* Sanitised above; inline render keeps reading order for assistive tech. */}
      <div dangerouslySetInnerHTML={{ __html: lead }} />
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-label={expanded ? 'Hide quoted text' : 'Show quoted text'}
        title={expanded ? 'Hide quoted text' : 'Show quoted text'}
        className="mt-2 inline-flex items-center rounded-full border border-border bg-secondary px-2.5 py-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>
      {expanded && (
        <div
          className={cn('mt-2 rounded-lg border-l-2 border-border bg-secondary/30 py-3 pl-3 pr-3')}
          // Sanitised above; inline render keeps reading order for assistive tech.
          dangerouslySetInnerHTML={{ __html: quoted }}
        />
      )}
    </div>
  );
}
