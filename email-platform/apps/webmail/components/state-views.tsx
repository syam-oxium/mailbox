import type { ReactNode } from 'react';
import { Loader2, Inbox, AlertTriangle } from 'lucide-react';

/**
 * Designed non-ideal states (Doc-2 UI-PRIN-006, UI-STATE-001/002/003).
 * Each state gives direction and is announced to assistive tech — never spinner- or colour-only.
 */

/** UI-STATE-001 — loading exposes busy status to AT (not spinner-only). */
export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex items-center gap-3 p-8 text-muted-foreground"
    >
      <Loader2 className="size-5 animate-spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

/** UI-STATE-002 — errors are specific, actionable, announced, associated with context. */
export function ErrorState({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-6"
    >
      <p className="flex items-center gap-2 font-semibold text-foreground">
        <AlertTriangle className="size-5 text-destructive" aria-hidden="true" />
        {title}
      </p>
      <p className="text-sm text-muted-foreground">{detail}</p>
      {action}
    </div>
  );
}

/** UI-STATE-003 — empty states provide a primary action. */
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 p-12 text-center">
      <Inbox className="size-10 text-muted-foreground" aria-hidden="true" />
      <h2 className="text-lg font-semibold">{title}</h2>
      {description ? <p className="max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      {action}
    </div>
  );
}

/** UI-STATE-003 — offline communicates queued/disabled actions. */
export function OfflineNotice({ queuedCount = 0 }: { queuedCount?: number }) {
  return (
    <p role="status" aria-live="polite" className="rounded-lg bg-muted px-3 py-2 text-sm">
      You’re offline. {queuedCount > 0 ? `${queuedCount} action(s) are queued and` : 'Actions are'}{' '}
      paused until the connection returns.
    </p>
  );
}
