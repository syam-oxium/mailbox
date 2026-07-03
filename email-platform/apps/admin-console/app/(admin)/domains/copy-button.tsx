'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyButtonProps {
  /** The exact text placed on the clipboard — copied verbatim, no trimming. */
  value: string;
  /** Accessible label, e.g. "Copy SPF value". */
  ariaLabel: string;
  /** Compact icon-only style for tight cells (e.g. the Host column). */
  compact?: boolean;
}

/**
 * One-click copy for a DNS record's Host/Value so the operator never hand-types a value (which is how
 * `I`/`l` swaps and dropped `v=…`/`…=` prefixes creep in). Falls back to `execCommand('copy')` because
 * the admin is currently served over plain HTTP, where `navigator.clipboard` is unavailable (it needs a
 * secure context).
 */
export function CopyButton({ value, ariaLabel, compact = false }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  async function writeClipboard(text: string): Promise<boolean> {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // fall through to the legacy path
      }
    }
    // Legacy fallback for non-secure (http) contexts.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  async function onCopy(): Promise<void> {
    const ok = await writeClipboard(value);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  }

  const base =
    'inline-flex shrink-0 items-center gap-1 rounded-md border border-border text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  const size = compact ? 'p-1' : 'px-2 py-1';

  return (
    <button type="button" onClick={onCopy} aria-label={ariaLabel} className={`${base} ${size}`}>
      {copied ? (
        <Check className="size-3.5 text-emerald-500" aria-hidden="true" />
      ) : (
        <Copy className="size-3.5" aria-hidden="true" />
      )}
      {!compact && <span>{copied ? 'Copied' : 'Copy'}</span>}
    </button>
  );
}
