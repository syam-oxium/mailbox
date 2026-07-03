'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@email-platform/ui';
import { RotateCw } from 'lucide-react';

/** Refresh the current view (Notion's list refresh affordance). */
export function ListRefresh() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Refresh"
      aria-busy={pending}
      onClick={() => start(() => router.refresh())}
      className="text-muted-foreground hover:text-foreground"
    >
      <RotateCw className={pending ? 'size-4 animate-spin' : 'size-4'} aria-hidden="true" />
    </Button>
  );
}
