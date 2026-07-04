'use client';

import { useState } from 'react';
import { Check, ClipboardCopy } from 'lucide-react';
import type { CheckedDnsRecord } from '@email-platform/identity-directory';
import { writeClipboard } from './clipboard';

/**
 * One tab-separated Type/Host/Value/Priority line per record — pastes cleanly into a spreadsheet,
 * a provider's bulk-import box, or a support ticket.
 */
export function formatDnsRecordsText(records: CheckedDnsRecord[]): string {
  return records
    .map((r) => [r.type, r.host, r.value, r.priority?.toString() ?? ''].join('\t'))
    .join('\n');
}

/**
 * Copies the entire record set in one click for operators who prefer to work through the list in
 * their provider's console rather than round-tripping per field. Same clipboard path (async API +
 * `execCommand` fallback for plain-HTTP deployments) as the per-record CopyButton.
 */
export function CopyAllButton({ records }: { records: CheckedDnsRecord[] }) {
  const [copied, setCopied] = useState(false);

  async function onCopy(): Promise<void> {
    const ok = await writeClipboard(formatDnsRecordsText(records));
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {copied ? (
        <Check className="size-3.5 text-emerald-500" aria-hidden="true" />
      ) : (
        <ClipboardCopy className="size-3.5" aria-hidden="true" />
      )}
      <span>{copied ? 'Copied' : 'Copy all DNS records'}</span>
    </button>
  );
}
