'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, X } from 'lucide-react';
import { Button } from '@email-platform/ui';
import { releaseQuarantine, denyQuarantine } from '@app/lib/security-actions';

export function QuarantineActions({ id, state }: { id: string; state: string }) {
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState(false);
  const router = useRouter();

  const act = (verb: 'release' | 'deny') =>
    startTransition(async () => {
      const result = verb === 'release' ? await releaseQuarantine(id) : await denyQuarantine(id);
      setFailed(!result.ok);
      if (!result.ok) {
        setStatus(`Review failed: ${result.error ?? 'unknown error'}`);
      } else if (verb === 'release') {
        // delivered reflects the actual re-delivery — 0 means a legacy entry with no retained content.
        setStatus(
          result.delivered && result.delivered > 0
            ? `Released — delivered to ${result.delivered} recipient(s).`
            : 'Released (no retained content to re-deliver).',
        );
      } else {
        setStatus('Message kept in quarantine (denied).');
      }
      router.refresh();
    });

  if (state !== 'pending_review') {
    return <span className="text-sm text-muted-foreground">Reviewed</span>;
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => act('release')}
        className="gap-1.5"
      >
        <Check className="size-4" aria-hidden="true" />
        Release
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => act('deny')}
        className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
      >
        <X className="size-4" aria-hidden="true" />
        Deny
      </Button>
      {/* UI-NOTIF: polite live region announcing the review outcome — visible when it matters. */}
      <span
        role="status"
        aria-live="polite"
        className={
          status
            ? failed
              ? 'text-xs text-destructive'
              : 'text-xs text-muted-foreground'
            : 'sr-only'
        }
      >
        {status}
      </span>
    </div>
  );
}
