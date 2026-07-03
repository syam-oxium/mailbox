'use client';

import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@email-platform/ui';
import { Eye, PenLine } from 'lucide-react';

/**
 * Presence + collision prevention (Doc-2 UI-PRIN-002, UI-QUEUE-003, UI-A11Y-019).
 * - Viewers are shown with a focus/hover tooltip (Radix: dismissible, hoverable, persistent).
 * - When another agent is replying, an assertive live region warns *before* a duplicate reply.
 */
export function PresenceIndicator({
  viewers,
  replyingBy,
}: {
  viewers: string[];
  replyingBy?: string | null;
}) {
  return (
    <div className="flex items-center gap-2">
      {viewers.length > 0 ? (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`${viewers.length} viewing this conversation`}
              >
                <Eye className="size-3" aria-hidden="true" />
                {viewers.length} viewing
              </button>
            </TooltipTrigger>
            <TooltipContent>{viewers.join(', ')}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : null}

      {replyingBy ? (
        <p
          role="alert"
          aria-live="assertive"
          className="inline-flex items-center gap-1 rounded-md bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning-foreground"
        >
          <PenLine className="size-3" aria-hidden="true" />
          {replyingBy} is replying — avoid a duplicate response
        </p>
      ) : null}
    </div>
  );
}
