'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, X } from 'lucide-react';
import { Button } from '@email-platform/ui';
import { releaseQuarantine, denyQuarantine } from '@app/lib/security-actions';

export function QuarantineActions({ id, state }: { id: string; state: string }) {
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState('');
  const router = useRouter();

  const act = (verb: 'release' | 'deny') =>
    startTransition(async () => {
      if (verb === 'release') await releaseQuarantine(id);
      else await denyQuarantine(id);
      setStatus(
        verb === 'release'
          ? 'Message released to recipients.'
          : 'Message kept in quarantine (denied).',
      );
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
      {/* UI-NOTIF: polite live region announcing the review outcome. */}
      <span role="status" aria-live="polite" className="sr-only">
        {status}
      </span>
    </div>
  );
}
