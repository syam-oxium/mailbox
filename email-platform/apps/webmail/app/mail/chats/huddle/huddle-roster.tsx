'use client';

import { useEffect, useRef, useState } from 'react';
import { Avatar, AvatarFallback, Button, cn } from '@email-platform/ui';
import { Mic, MicOff, Users } from 'lucide-react';
import { avatarClass, displayName, initials } from '@app/lib/ui-helpers';
import type { HuddleParticipantView } from './use-huddle';

export interface HuddleRosterProps {
  participants: HuddleParticipantView[];
  /** Everyone currently talking, so the roster can ring the active speakers (from `useActiveSpeaker`). */
  speakingEmails: ReadonlySet<string>;
  className?: string;
}

/** The list of everyone in the huddle — avatar, name, and a live mic (speaking) / muted indicator. */
export function HuddleRoster({ participants, speakingEmails, className }: HuddleRosterProps) {
  return (
    <ul className={cn('space-y-0.5', className)}>
      {participants.map((p) => {
        const name = displayName(p.email);
        const speaking = speakingEmails.has(p.email) && !p.muted;
        return (
          <li key={p.email} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1">
            <Avatar
              className={cn(
                'size-7 shrink-0 ring-2 ring-transparent transition-colors',
                speaking && 'ring-emerald-500',
              )}
            >
              <AvatarFallback className={cn('text-[10px] font-semibold', avatarClass(p.email))}>
                {initials(p.email)}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1 truncate text-sm">
              {p.isSelf ? `${name} (you)` : name}
            </span>
            {p.muted ? (
              <MicOff className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : (
              <Mic
                className={cn(
                  'size-3.5 shrink-0',
                  speaking ? 'text-emerald-600' : 'text-muted-foreground',
                )}
                aria-hidden="true"
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export interface HuddleRosterButtonProps {
  participants: HuddleParticipantView[];
  speakingEmails: ReadonlySet<string>;
}

/**
 * A "people" button showing the participant count. HOVER reveals the roster (Slack-style peek), and a
 * CLICK pins it open (dismiss on Escape / outside click). This is the Stage-1 roster; the org search +
 * "ring to join" affordance lands here in Stage 2.
 */
export function HuddleRosterButton({ participants, speakingEmails }: HuddleRosterButtonProps) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pinned) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setPinned(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPinned(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [pinned]);

  const open = pinned || hovered;

  return (
    <div
      className="relative"
      ref={ref}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label="Show participants"
        aria-expanded={open}
        onClick={() => setPinned((p) => !p)}
        className="gap-1.5"
      >
        <Users className="size-4" aria-hidden="true" />
        {participants.length}
      </Button>
      {open && (
        <div className="absolute bottom-full right-0 z-40 mb-2 w-60 rounded-2xl border border-border bg-popover p-2 text-left shadow-lg">
          <p className="px-1.5 pb-1 text-xs font-medium text-muted-foreground">
            In this huddle · {participants.length}
          </p>
          <HuddleRoster participants={participants} speakingEmails={speakingEmails} />
        </div>
      )}
    </div>
  );
}
