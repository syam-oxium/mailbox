'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, AvatarFallback, Button, cn } from '@email-platform/ui';
import { BellRing, Check, Loader2, Mic, MicOff, Search, Users } from 'lucide-react';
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
        // Meeting guests carry their entered name (their synthetic address is meaningless).
        const name = p.name ?? displayName(p.email);
        const seed = p.name ?? p.email;
        const speaking = speakingEmails.has(p.email) && !p.muted;
        return (
          <li key={p.email} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1">
            <Avatar
              className={cn(
                'size-7 shrink-0 ring-2 ring-transparent transition-colors',
                speaking && 'ring-emerald-500',
              )}
            >
              <AvatarFallback className={cn('text-[10px] font-semibold', avatarClass(seed))}>
                {initials(seed)}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1 truncate text-sm">
              {p.isSelf ? `${name} (you)` : name}
            </span>
            {p.guest && (
              <span
                className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-600"
                title="Joined from a shared link — not a verified member"
              >
                Unverified
              </span>
            )}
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

/** A ring candidate: an org member who is not already in the huddle. */
export interface RingCandidate {
  email: string;
  name: string;
}

/** Per-candidate ring delivery state, driving the row's button label. */
type RingState = 'ringing' | 'rung' | 'failed';

export interface HuddleRosterButtonProps {
  participants: HuddleParticipantView[];
  speakingEmails: ReadonlySet<string>;
  /**
   * Org members offered in the "ring someone" search (Stage 2). Participants and self are filtered
   * out here. Omit (with `onRing`) to hide the invite section — e.g. DM huddles, which cap at 2.
   */
  orgUsers?: RingCandidate[];
  /** Ring `email` to join this huddle. Resolves true when the ring was delivered. */
  onRing?: (email: string) => Promise<boolean>;
  /**
   * Which button edge the popover anchors to. Use `'left'` when the button sits at the LEFT of its
   * container (the expanded panel's footer) so the popover opens rightward INSIDE the panel instead of
   * overhanging — and getting clipped at — the panel's left border. Defaults to `'right'` (mini widget,
   * where the popover overhangs leftward over the page).
   */
  align?: 'left' | 'right';
}

/**
 * A "people" button showing the participant count. HOVER reveals the roster (Slack-style peek), and a
 * CLICK pins it open (dismiss on Escape / outside click). When `onRing` is provided (channel huddles),
 * the pinned popover also offers an org-member SEARCH where each match can be rung — they get an
 * in-app invite message with a Join button.
 */
export function HuddleRosterButton({
  participants,
  speakingEmails,
  orgUsers,
  onRing,
  align = 'right',
}: HuddleRosterButtonProps) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [query, setQuery] = useState('');
  const [ringStates, setRingStates] = useState<Record<string, RingState>>({});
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

  // Ring candidates: org members who are not already in the huddle, filtered by the search query.
  const candidates = useMemo(() => {
    if (!onRing || !orgUsers) return [];
    const inHuddle = new Set(participants.map((p) => p.email));
    const q = query.trim().toLowerCase();
    return orgUsers
      .filter((u) => !inHuddle.has(u.email.trim().toLowerCase()))
      .filter((u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
      .slice(0, 8);
  }, [onRing, orgUsers, participants, query]);

  const ring = (email: string) => {
    if (!onRing || ringStates[email] === 'ringing') return;
    setRingStates((s) => ({ ...s, [email]: 'ringing' }));
    void onRing(email).then((ok) => {
      setRingStates((s) => ({ ...s, [email]: ok ? 'rung' : 'failed' }));
    });
  };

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
        <div
          className={cn(
            // Height-capped + scrollable so a big roster/ring list never outgrows the panel it opens in.
            'absolute bottom-full z-40 mb-2 max-h-[min(60vh,420px)] w-64 overflow-y-auto rounded-2xl border border-border bg-popover p-2 text-left shadow-lg scrollbar-soft',
            align === 'left' ? 'left-0' : 'right-0',
          )}
        >
          <p className="px-1.5 pb-1 text-xs font-medium text-muted-foreground">
            In this huddle · {participants.length}
          </p>
          <HuddleRoster participants={participants} speakingEmails={speakingEmails} />

          {onRing && orgUsers && (
            <div className="mt-2 border-t border-border pt-2">
              <label className="relative block px-0.5">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  placeholder="Add people — search to ring"
                  aria-label="Search people to ring"
                  onChange={(e) => setQuery(e.target.value)}
                  // Typing needs the popover to survive a mouse-leave — pin it on focus.
                  onFocus={() => setPinned(true)}
                  className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-2 text-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </label>
              {candidates.length > 0 ? (
                <ul className="mt-1.5 space-y-0.5">
                  {candidates.map((u) => {
                    const state = ringStates[u.email];
                    return (
                      <li
                        key={u.email}
                        className="flex items-center gap-2.5 rounded-lg px-1.5 py-1"
                      >
                        <Avatar className="size-7 shrink-0">
                          <AvatarFallback
                            className={cn('text-[10px] font-semibold', avatarClass(u.email))}
                          >
                            {initials(u.email)}
                          </AvatarFallback>
                        </Avatar>
                        <span className="min-w-0 flex-1 truncate text-sm">{u.name}</span>
                        <Button
                          type="button"
                          variant={state === 'rung' ? 'secondary' : 'outline'}
                          size="sm"
                          disabled={state === 'ringing' || state === 'rung'}
                          aria-label={`Ring ${u.name}`}
                          onClick={() => ring(u.email)}
                          className="h-7 gap-1 px-2 text-xs"
                        >
                          {state === 'ringing' ? (
                            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                          ) : state === 'rung' ? (
                            <Check className="size-3 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <BellRing className="size-3" aria-hidden="true" />
                          )}
                          {state === 'rung' ? 'Rung' : state === 'failed' ? 'Retry' : 'Ring'}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-1.5 px-1.5 text-xs text-muted-foreground">
                  {query ? 'No one matches your search.' : 'Everyone is already here.'}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
