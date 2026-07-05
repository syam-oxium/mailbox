'use client';

import { useEffect, useRef } from 'react';
import { MonitorUp } from 'lucide-react';
import { displayName } from '@app/lib/ui-helpers';

export interface ScreenTileProps {
  /** Normalized email of the participant presenting this screen. */
  presenterEmail: string;
  /** True when the presenter is the signed-in user (labels the tile "Your screen"). */
  isSelf: boolean;
  /** The shared-screen `MediaStream` — the large presenting tile binds its `<video>` to this. */
  stream: MediaStream | null;
}

/**
 * The LARGE presenting tile (huddle plan §8, M3): a rounded-rect `<video autoplay playsinline>` bound
 * to the presenter's shared-screen stream. Rendered by the dock when anyone is presenting, with the
 * participant tiles demoted to a filmstrip. `object-contain` keeps shared text legible (never cropped);
 * the self screen is NOT mirrored (a screen is not a selfie) and is muted (it carries no audio anyway).
 * Pure presentation — the stream comes from `use-huddle`. Our beige/serif tokens, `@email-platform/ui`.
 */
export function ScreenTile({ presenterEmail, isSelf, stream }: ScreenTileProps) {
  const name = displayName(presenterEmail);
  const label = isSelf ? 'Your screen' : `${name.split(' ')[0]}'s screen`;
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Bind the stream imperatively (srcObject is not a serializable attribute). Both srcObject and play()
  // are unimplemented in jsdom and throw synchronously, so guard defensively (mirrors ParticipantTile).
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    try {
      if (stream) {
        if (el.srcObject !== stream) el.srcObject = stream;
        void el.play?.()?.catch(() => {});
      } else {
        el.srcObject = null;
      }
    } catch {
      // jsdom (or a browser mid-teardown) — media playback is best-effort; never break the render.
    }
  }, [stream]);

  return (
    <div
      className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-xl bg-background/80 ring-1 ring-border"
      title={label}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label={`${label} presentation`}
        className="h-full w-full object-contain"
      />
      <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 text-[11px] font-medium text-primary ring-1 ring-border">
        <MonitorUp className="size-3" aria-hidden="true" />
        {label}
      </span>
    </div>
  );
}
