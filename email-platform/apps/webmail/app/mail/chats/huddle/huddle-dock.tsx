'use client';

import { useCallback, useMemo } from 'react';
import { cn } from '@email-platform/ui';
import { Headphones, Loader2 } from 'lucide-react';
import { useHuddle, type HuddleParticipantView } from './use-huddle';
import { ParticipantTile } from './participant-tile';
import { ScreenTile } from './screen-tile';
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
  /**
   * Layout mode. `'band'` (default) = a full-width strip under the channel header (legacy). `'panel'` =
   * a full-height side column beside the chat (video fills, controls pinned to the bottom) — the
   * horizontal, video-call-style layout.
   */
  variant?: 'band' | 'panel';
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
 * `useHuddle` media engine and renders the participant tiles + mute/video/screen-share/device/leave
 * controls. In `'panel'` mode it fills a side column beside the chat (horizontal split); in `'band'`
 * mode it is the legacy full-width strip. Leaving (or a failed connect) calls `onClose`. Beige/serif
 * tokens; no raw radix.
 */
export function HuddleDock({ myEmail, ticket, onClose, variant = 'band' }: HuddleDockProps) {
  const {
    status,
    participants,
    muted,
    videoOn,
    videoAvailable,
    speaking,
    localStream,
    remoteStreams,
    screensharing,
    localScreenStream,
    remoteScreenStreams,
    toggleMute,
    toggleVideo,
    toggleScreenshare,
    audioInputs,
    videoInputs,
    selectedMicId,
    selectedCamId,
    selectMic,
    selectCam,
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

  /** The shared-screen stream for a presenter: the local capture for self, a remote screen for a peer. */
  const screenFor = useCallback(
    (p: HuddleParticipantView): MediaStream | null =>
      p.isSelf ? localScreenStream : (remoteScreenStreams.get(p.email) ?? null),
    [localScreenStream, remoteScreenStreams],
  );

  if (!ticket) return null;

  const panel = variant === 'panel';
  const connecting = status === 'connecting';
  const failed = status === 'failed';
  // Presenting (M3): the FIRST participant whose screen stream is live drives the large presenting tile
  // and demotes the participant tiles to a filmstrip. Falls back to the M2 grid when nobody is sharing.
  const presenter = participants.find((p) => p.screensharing && screenFor(p) != null) ?? null;
  // Video-first (Slack) once anyone's camera is on: show the responsive tile GRID. When everyone is
  // audio-only the M0 compact strip layout is preserved unchanged.
  const anyVideo = participants.some((p) => p.video && streamFor(p) != null);

  const controls = (
    <HuddleControls
      muted={muted}
      onToggleMute={toggleMute}
      videoOn={videoOn}
      videoAvailable={videoAvailable}
      onToggleVideo={toggleVideo}
      screensharing={screensharing}
      onToggleScreenshare={toggleScreenshare}
      audioInputs={audioInputs}
      videoInputs={videoInputs}
      selectedMicId={selectedMicId}
      selectedCamId={selectedCamId}
      onSelectMic={selectMic}
      onSelectCam={selectCam}
      onLeave={leaveAndClose}
    />
  );

  const tiles = presenter ? (
    // Presenting layout (M3): one LARGE screen tile with the participants demoted to a filmstrip.
    <div className="flex flex-col gap-2">
      <div className={cn('flex min-h-0', panel ? 'h-56 sm:h-72' : 'h-64')}>
        <ScreenTile
          presenterEmail={presenter.email}
          isSelf={presenter.email === selfEmail}
          stream={screenFor(presenter)}
        />
      </div>
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-soft pb-1">
        {participants.map((p) => (
          <div
            key={p.email}
            className="flex aspect-video w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-background/60 p-1 ring-1 ring-border"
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
    </div>
  ) : (
    anyVideo && (
      <div className={cn('grid gap-2', panel ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2')}>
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
    )
  );

  const statusBlock = (
    <>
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
    </>
  );

  // The M0 audio-only strip (small avatar tiles) — shown ONLY when nobody has video/screen up, so the
  // tiles are never drawn twice with the grid/filmstrip above.
  const audioStrip =
    anyVideo || presenter ? null : (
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
    );

  // PANEL: a full-height column — the video area fills + scrolls, the controls pin to the bottom.
  if (panel) {
    return (
      <div aria-label="Huddle" className="flex h-full min-h-0 flex-col bg-accent/40">
        <div className="min-h-0 flex-1 overflow-auto p-3">{tiles || audioStrip}</div>
        <div className="flex flex-col gap-2 border-t border-border p-3">
          <div className="flex items-center gap-3">{statusBlock}</div>
          {controls}
        </div>
      </div>
    );
  }

  // BAND (legacy): a full-width strip under the channel header.
  return (
    <div aria-label="Huddle" className="border-b border-border bg-accent/40">
      {tiles && <div className="px-4 pt-3 md:px-6">{tiles}</div>}
      <div className="flex items-center gap-3 px-4 py-2 md:px-6">
        {statusBlock}
        {audioStrip ?? <div className="min-w-0 flex-1" />}
        {controls}
      </div>
    </div>
  );
}
