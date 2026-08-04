'use client';

import { useEffect, useRef } from 'react';
import { Avatar, AvatarFallback, cn } from '@email-platform/ui';
import { MicOff, MonitorUp, VideoOff } from 'lucide-react';
import { avatarClass, displayName, initials } from '@app/lib/ui-helpers';
import type { HuddleParticipantView } from './use-huddle';

export interface ParticipantTileProps {
  participant: HuddleParticipantView;
  /** True when THIS participant is currently speaking (only meaningful for self in M0). */
  speaking?: boolean;
  /**
   * The participant's `MediaStream` — the local stream for self, the remote stream for a peer (M2).
   * When present AND `participant.video` is on, the tile renders a live `<video>`; otherwise it falls
   * back to the avatar-on-gradient.
   */
  stream?: MediaStream | null;
  /**
   * Grid mode (expanded video view): the media fills its cell (`h-full w-full`) instead of the small
   * fixed strip tile used in the collapsed dock. Defaults to false so the dock strip is unchanged.
   */
  fill?: boolean;
}

/**
 * One person's tile in the huddle dock (huddle plan §5.4, §7). When the participant's camera is on and
 * a stream is available it renders a rounded-rect `<video autoplay playsinline>` (muted + mirrored for
 * self, so you never hear yourself and see a natural selfie view); otherwise a color-seeded avatar on a
 * gradient. A green "speaking" ring, a camera-off glyph, and a muted glyph overlay the tile. Pure
 * presentation — all state comes from `use-huddle`. Our beige/serif tokens, `@email-platform/ui` only.
 */
export function ParticipantTile({
  participant,
  speaking = false,
  stream = null,
  fill = false,
}: ParticipantTileProps) {
  // Meeting guests carry their entered name on the wire (their synthetic @guest.meet address is
  // meaningless to the directory); members derive from their email as before.
  const name = participant.name ?? displayName(participant.email);
  const avatarSeed = participant.name ?? participant.email;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const showVideo = participant.video && stream != null;

  // Bind the stream to the <video> element imperatively (srcObject is not a serializable attribute).
  // Both srcObject and play() are unimplemented in jsdom and throw synchronously, so guard defensively.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    try {
      if (showVideo && stream) {
        if (el.srcObject !== stream) el.srcObject = stream;
        void el.play?.()?.catch(() => {});
      } else {
        el.srcObject = null;
      }
    } catch {
      // jsdom (or a browser mid-teardown) — media playback is best-effort; never break the render.
    }
  }, [showVideo, stream]);

  const ring = speaking && !participant.muted && 'ring-emerald-500';
  return (
    <div
      className={cn(
        fill
          ? 'flex h-full min-h-0 w-full flex-col items-center gap-1'
          : 'flex w-14 shrink-0 flex-col items-center gap-1',
      )}
      title={name}
    >
      <span className={cn('relative', fill && 'block min-h-0 w-full flex-1')}>
        {showVideo ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={participant.isSelf}
            aria-label={`${name} video`}
            className={cn(
              'rounded-lg object-cover ring-2 ring-transparent transition-colors',
              fill ? 'h-full w-full' : 'size-10',
              participant.isSelf && '-scale-x-100', // mirror the self-view like a webcam preview
              ring,
            )}
          />
        ) : fill ? (
          <div
            className={cn(
              'flex h-full w-full items-center justify-center rounded-lg bg-sidebar-accent ring-2 ring-transparent transition-colors',
              ring,
            )}
          >
            <Avatar className="size-16">
              <AvatarFallback className={cn('text-lg font-semibold', avatarClass(avatarSeed))}>
                {initials(avatarSeed)}
              </AvatarFallback>
            </Avatar>
          </div>
        ) : (
          <Avatar className={cn('size-10 ring-2 ring-transparent transition-colors', ring)}>
            <AvatarFallback className={cn('text-[11px] font-semibold', avatarClass(avatarSeed))}>
              {initials(avatarSeed)}
            </AvatarFallback>
          </Avatar>
        )}
        {participant.muted && (
          <span
            className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-background text-muted-foreground ring-1 ring-border"
            aria-label={`${name} is muted`}
          >
            <MicOff className="size-2.5" aria-hidden="true" />
          </span>
        )}
        {!participant.video && (
          <span
            className="absolute -bottom-0.5 -left-0.5 flex size-4 items-center justify-center rounded-full bg-background text-muted-foreground ring-1 ring-border"
            aria-label={`${name} has their camera off`}
          >
            <VideoOff className="size-2.5" aria-hidden="true" />
          </span>
        )}
        {participant.screensharing && (
          <span
            className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-background text-primary ring-1 ring-border"
            aria-label={`${name} is presenting`}
          >
            <MonitorUp className="size-2.5" aria-hidden="true" />
          </span>
        )}
      </span>
      <span className="flex max-w-full items-center gap-1 text-[11px] text-muted-foreground">
        <span className="truncate">{participant.isSelf ? 'You' : name.split(' ')[0]}</span>
        {participant.guest && (
          <span
            className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-px text-[9px] font-medium text-amber-600"
            title="Joined from a shared link — not a verified member"
          >
            Unverified
          </span>
        )}
      </span>
    </div>
  );
}
