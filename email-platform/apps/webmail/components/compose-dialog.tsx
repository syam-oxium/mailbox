'use client';

import { useState } from 'react';
import { Button, cn } from '@email-platform/ui';
import { PenSquare } from 'lucide-react';
import { ComposeWindow } from '@app/components/compose-window';

/**
 * Self-contained compose trigger + window. The app shell drives composing via shared state (so the
 * docked panel persists), but this wrapper keeps a standalone, testable Compose affordance.
 */
export function ComposeDialog({
  triggerClassName,
  triggerLabel = 'Compose',
  from = 'me@acme.com',
}: {
  triggerClassName?: string;
  triggerLabel?: string;
  from?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" className={cn(triggerClassName)} onClick={() => setOpen(true)}>
        <PenSquare className="size-4" aria-hidden="true" />
        {triggerLabel}
      </Button>
      <ComposeWindow open={open} onOpenChange={setOpen} from={from} />
    </>
  );
}
