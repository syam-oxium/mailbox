'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Avatar, AvatarFallback, Badge, Button, cn } from '@email-platform/ui';
import { AlertTriangle } from 'lucide-react';
import { assignToMe, setState, simulateCollision } from '@app/lib/shared-actions';
import { avatarClass, initials } from '@app/lib/ui-helpers';

export interface ConversationRow {
  id: string;
  subject: string;
  state: string;
  assignee: string | null;
}

const STATE_LABEL: Record<string, string> = {
  open: '○ Open',
  assigned: '◐ Assigned',
  pending: '◔ Pending',
  closed: '● Closed',
};

export function SharedConversationRow({ convo }: { convo: ConversationRow }) {
  const [pending, startTransition] = useTransition();
  const [collision, setCollision] = useState(false);
  const router = useRouter();

  const run = (fn: () => Promise<unknown>) =>
    startTransition(async () => {
      await fn();
      router.refresh();
    });

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-soft transition-shadow hover:shadow-card sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <Avatar className="mt-0.5 size-9 shrink-0">
          <AvatarFallback className={cn('text-xs font-semibold', avatarClass(convo.subject))}>
            {initials(convo.subject)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate font-semibold">{convo.subject}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant={convo.state === 'closed' ? 'outline' : 'secondary'}>
              {STATE_LABEL[convo.state] ?? convo.state}
            </Badge>
            <span>{convo.assignee ? `Assigned to ${convo.assignee}` : 'Unassigned'}</span>
          </div>
          {collision && (
            <p
              role="alert"
              className="mt-2 flex items-center gap-2 rounded-lg bg-warning/15 px-3 py-1.5 text-sm font-medium text-foreground"
            >
              <AlertTriangle className="size-4 shrink-0 text-warning" aria-hidden="true" />
              Another agent is replying to this conversation right now.
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:shrink-0" aria-busy={pending}>
        <Button size="sm" variant="outline" onClick={() => run(() => assignToMe(convo.id))}>
          Assign to me
        </Button>
        {convo.state !== 'closed' ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => run(() => setState(convo.id, 'closed'))}
          >
            Close
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => run(() => setState(convo.id, 'open'))}>
            Reopen
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            startTransition(async () => {
              setCollision(await simulateCollision(convo.id));
            })
          }
        >
          Open
        </Button>
      </div>
    </li>
  );
}
