'use client';

import { PenSquare, Reply } from 'lucide-react';
import { useCompose } from '@app/components/compose-context';

/**
 * Compose/Reply triggers for a linked external account (SYS-EXT-001). Both open the SAME docked
 * rich-text composer as the primary mailbox (via the shell's compose context) — recipient chips,
 * formatting, attachments, signatures — with From switched to the external address and the send
 * relayed through that account's own SMTP server.
 */
export function ExternalCompose({
  accountId,
  accountEmail,
  initialTo = '',
  initialSubject = '',
  triggerLabel = 'Compose',
}: {
  accountId: string;
  accountEmail: string;
  initialTo?: string;
  initialSubject?: string;
  triggerLabel?: string;
}) {
  const compose = useCompose();
  const isReply = triggerLabel === 'Reply';

  return (
    <button
      type="button"
      onClick={() =>
        compose.open({
          external: { accountId, accountEmail },
          ...(initialTo ? { to: initialTo } : {}),
          ...(initialSubject ? { subject: initialSubject } : {}),
        })
      }
      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {isReply ? (
        <Reply className="size-3.5" aria-hidden="true" />
      ) : (
        <PenSquare className="size-3.5" aria-hidden="true" />
      )}
      {triggerLabel}
    </button>
  );
}
