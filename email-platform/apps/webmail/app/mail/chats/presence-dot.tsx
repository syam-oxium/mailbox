'use client';

import { cn } from '@email-platform/ui';

export interface PresenceDotProps {
  /** Whether the subject is currently online (drives the filled green dot vs. a muted hollow ring). */
  online: boolean;
  /** Accessible label, e.g. the user's name. Rendered as an sr-only status so screen readers hear it. */
  label: string;
  /** Extra classes for positioning (e.g. absolute overlay on an avatar). */
  className?: string;
}

/**
 * A small presence indicator (§3.3). Online → a filled emerald dot; offline/away → a muted hollow
 * ring (never nothing, so a row's layout doesn't jump when a peer goes offline). Uses emerald-500,
 * the one status colour outside our beige-white token set, ringed with the surface for contrast on
 * top of an avatar. The status is announced to assistive tech via an sr-only string.
 */
export function PresenceDot({ online, label, className }: PresenceDotProps) {
  return (
    <span
      className={cn(
        'inline-block size-2.5 rounded-full ring-2 ring-card',
        online ? 'bg-emerald-500' : 'border border-muted-foreground/40 bg-transparent',
        className,
      )}
    >
      <span className="sr-only">{online ? `${label} is online` : `${label} is offline`}</span>
    </span>
  );
}
