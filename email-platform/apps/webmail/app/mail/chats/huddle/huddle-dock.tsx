'use client';

import { useCallback, useMemo } from 'react';
import { cn } from '@email-platform/ui';
import { Headphones, Loader2 } from 'lucide-react';
import { useHuddle, type HuddleParticipantView } from './use-huddle';
import { ParticipantTile } from './participant-tile';
import { HuddleControls } from './huddle-controls';
import type { HuddleTicket } from './actions';

export interface HuddleDockProps {
  /** The signed-in user's email — for the deterministic-initiator tie-break in `use-huddle`. */
  myEmail: string;
  /**
   * The minted ticket for the call the user is joining, or `null` when no huddle is being joined
   * (the dock renders nothing). The parent shell mints it via `mintHuddleTicket` on Start/Join.
   */
  ticket: HuddleTicket | null;
  /** Called when the user leaves (or the call fails) so the shell can drop the ticket + close the dock. */
  onClose: () => void;
}

/** A short, human status line for the dock header while the call is coming up or has ended. */
function statusLabel(status: ReturnType<typeof useHuddle>['status']): string {
  switch (status) {
    case 'connecting':
      return 'Connecting…';
    case 'connected':
      return 'In huddle';
    case 'failed':
      return 'Huddle unavailable';
    case 'left':
      return 'Leaving…';
    default:
      return 'Huddle';
  }
}

/**
 * The active-call dock (huddle plan §5.4): mounted ONLY while `ticket` is non-null. It owns the
 * `useHuddle` media engine and renders a compact bar under the channel header — a status line, the
 * participant tiles, and mute/leave controls. Leaving (or a failed connect) calls `onClose` so the
 * shell unmounts the dock and clears the ticket. Beige/serif tokens; no raw radix.
 */
export function HuddleDock({ myEmail, ticket, onClose }: HuddleDockProps) {
  const {
    status,
    participants,
    muted,
    videoOn,
    videoAvailable,
    speaking,
    localStream,
    remoteStreams,
    toggleMute,
    toggleVideo,
    leave,
  } = useHuddle({ myEmail, ticket });

  const leaveAndClose = () => {
    leave();
    onClose();
  };

  const selfEmail = useMemo(() => myEmail.trim().toLowerCase(), [myEmail]);

  /** The stream backing a participant's tile: the local stream for self, a remote stream for a peer. */
  const streamFor = useCallback(
    (p: HuddleParticipantView): MediaStream | null =>
      p.isSelf ? localStream : (remoteStreams.get(p.email) ?? null),
    [localStream, remoteStreams],
  );

  if (!ticket) return null;

  const connecting = status === 'connecting';
  const failed = status === 'failed';
  // Video-first (Slack) once anyone's camera is on: show the responsive tile GRID. When everyone is
  // audio-only the M0 compact strip layout is preserved unchanged.
  const anyVideo = participants.some((p) => p.video && streamFor(p) != null);

  return (
    <div aria-label="Huddle" className="border-b border-border bg-accent/40">
      {anyVideo && (
        <div className="grid grid-cols-2 gap-2 px-4 pt-3 md:px-6">
          {participants.map((p) => (
            <div
              key={p.email}
              className="flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-background/60 p-1 ring-1 ring-border"
            >
              <ParticipantTile
                participant={p}
                speaking={p.email === selfEmail && speaking}
                stream={streamFor(p)}
                fill
              />
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3 px-4 py-2 md:px-6">
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-full',
            failed ? 'bg-destructive/10 text-destructive' : 'bg-emerald-500/15 text-emerald-600',
          )}
        >
          {connecting ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Headphones className="size-4" aria-hidden="true" />
          )}
        </span>

        <div className="min-w-0">
          <p className="text-sm font-medium leading-tight">{statusLabel(status)}</p>
          <p className="text-xs text-muted-foreground">
            {participants.length} {participants.length === 1 ? 'person' : 'people'}
          </p>
        </div>

        {/* The M0 audio-only strip: small avatar tiles. When any camera is on the video GRID above
            takes over instead, so tiles are never rendered twice. A spacer keeps the controls right. */}
        {anyVideo ? (
          <div className="min-w-0 flex-1" />
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto scrollbar-soft">
            {participants.map((p) => (
              <ParticipantTile
                key={p.email}
                participant={p}
                speaking={p.email === selfEmail && speaking}
                stream={streamFor(p)}
              />
            ))}
          </div>
        )}

        <HuddleControls
          muted={muted}
          onToggleMute={toggleMute}
          videoOn={videoOn}
          videoAvailable={videoAvailable}
          onToggleVideo={toggleVideo}
          onLeave={leaveAndClose}
        />
      </div>
    </div>
  );
}
