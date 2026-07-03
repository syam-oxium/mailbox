'use client';

import { useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
  cn,
} from '@email-platform/ui';
import { Star, Archive, Trash2, MailOpen } from 'lucide-react';
import { starMessage, archiveMessage, trashMessage, markThreadRead } from '@app/lib/mail-actions';

function ActionButton({
  label,
  pressed,
  destructive,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  destructive?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          aria-pressed={pressed}
          onClick={onClick}
          className={cn(
            'text-muted-foreground hover:text-foreground',
            pressed && 'text-warning hover:text-warning',
            destructive && 'hover:bg-destructive/10 hover:text-destructive',
          )}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function ThreadActions({ messageIds, starred }: { messageIds: string[]; starred: boolean }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<void>) =>
    startTransition(async () => {
      await fn();
      router.refresh();
    });

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex items-center gap-0.5" aria-busy={pending}>
        <ActionButton
          label={starred ? 'Starred' : 'Star'}
          pressed={starred}
          onClick={() => run(async () => void (await starMessage(messageIds[0]!, !starred)))}
        >
          <Star className={cn('size-4', starred && 'fill-current')} aria-hidden="true" />
        </ActionButton>
        <ActionButton
          label="Mark unread"
          onClick={() => run(async () => void (await markThreadRead(messageIds[0]!, false)))}
        >
          <MailOpen className="size-4" aria-hidden="true" />
        </ActionButton>
        <ActionButton
          label="Archive"
          onClick={() =>
            run(() => Promise.all(messageIds.map((id) => archiveMessage(id))).then(() => {}))
          }
        >
          <Archive className="size-4" aria-hidden="true" />
        </ActionButton>
        <ActionButton
          label="Delete"
          destructive
          onClick={() =>
            run(() => Promise.all(messageIds.map((id) => trashMessage(id))).then(() => {}))
          }
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </ActionButton>
      </div>
    </TooltipProvider>
  );
}
