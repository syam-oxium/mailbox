'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, cn } from '@email-platform/ui';
import {
  Check,
  Headphones,
  Link2,
  Loader2,
  Maximize,
  Maximize2,
  Mic,
  MicOff,
  Minimize,
  Minimize2,
  PhoneOff,
  Pin,
  Video,
  VideoOff,
} from 'lucide-react';
import { displayName } from '@app/lib/ui-helpers';
import { useHuddle, type HuddleParticipantView } from './use-huddle';
import { useHuddleRecorder, formatElapsed, recordGridCols } from './use-huddle-recorder';
import { useActiveSpeaker } from './use-active-speaker';
import { ParticipantTile } from './participant-tile';
import { ScreenTile } from './screen-tile';
import { HuddleControls } from './huddle-controls';
import { HuddleRosterButton, type RingCandidate } from './huddle-roster';
import { huddleJoinUrl } from './ring';
import { ringToHuddle, type HuddleTicket } from './actions';

export interface HuddleDockProps {
  /** The signed-in user's email — for the deterministic-initiator tie-break in `use-huddle`. */
  myEmail: string;
  /**
   * The minted ticket for the call the user is joining, or `null` when no huddle is being joined
   * (the dock renders nothing). The parent shell mints it via `mintHuddleTicket` on Start/Join.
   */
  ticket: HuddleTicket | null;
  /** Called when the user leaves (or the call ends/fails) so the shell can drop the ticket + close it. */
  onClose: () => void;
  /** The huddle's conversation id — powers the "Copy link" share affordance. Optional (unit tests omit it). */
  conversationId?: string;
  /** The conversation's display title, for the "Huddle in #channel" info label. */
  conversationTitle?: string;
  /** The conversation kind, to phrase the info label (`#channel` vs `with <name>`). */
  conversationKind?: 'channel' | 'dm';
  /** Org members offered in the roster's "ring someone" search (channel huddles only, Stage 2). */
  orgUsers?: RingCandidate[];
}

/** A short, human status line for the dock while the call is coming up or has ended. */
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

/** "Copy link" button — copies the huddle's AUTO-JOIN deep link (`?huddle=1`), with a transient
 * "Copied" confirmation. A signed-in recipient who opens it lands in the conversation and joins the
 * huddle directly (membership still enforced server-side at ticket mint). */
function CopyLinkButton({ conversationId }: { conversationId: string }) {
  const [copied, setCopied] = useState(false);
  const onCopy = useCallback(async () => {
    try {
      const url = `${window.location.origin}${huddleJoinUrl(conversationId)}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked (no permission / insecure context) — leave the button idle rather than error.
    }
  }, [conversationId]);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-label="Copy huddle link"
      onClick={() => void onCopy()}
      className="gap-1.5"
    >
      {copied ? (
        <Check className="size-4 text-emerald-600" aria-hidden="true" />
      ) : (
        <Link2 className="size-4" aria-hidden="true" />
      )}
      {copied ? 'Copied' : 'Copy link'}
    </Button>
  );
}

/**
 * The active-call dock (huddle plan §5.4) — a FLOATING Slack-style widget mounted while `ticket` is set.
 * It owns the `useHuddle` media engine and renders in two states the user toggles: a compact `mini`
 * card (a strip of tiles + core controls) and an `expanded` panel (the full video stage + all controls,
 * roster, copy-link). The person talking is highlighted (`useActiveSpeaker`). The call ends → the dock
 * closes (via the `status → 'left'` effect); re-joining re-mounts it. Beige/serif tokens; no raw radix.
 */
export function HuddleDock({
  myEmail,
  ticket,
  onClose,
  conversationId,
  conversationTitle,
  conversationKind,
  orgUsers,
}: HuddleDockProps) {
  const {
    status,
    participants,
    muted,
    videoOn,
    videoAvailable,
    localStream,
    remoteStreams,
    screensharing,
    localScreenStream,
    remoteScreenStreams,
    toggleMute,
    toggleVideo,
    toggleScreenshare,
    screenPaused,
    stopScreenshare,
    continueScreenshare,
    changeScreenshare,
    audioInputs,
    videoInputs,
    selectedMicId,
    selectedCamId,
    selectMic,
    selectCam,
    leave,
  } = useHuddle({ myEmail, ticket });

  // Client-side recording (composites the live tiles + mixes audio → downloadable .webm). Reads the
  // same streams the dock renders; never touches the socket/peer engine.
  const recorder = useHuddleRecorder({
    localStream,
    remoteStreams,
    localScreenStream,
    remoteScreenStreams,
  });

  const selfEmail = useMemo(() => myEmail.trim().toLowerCase(), [myEmail]);

  // Who is talking right now — drives the emerald "speaking" ring on each tile (only the person
  // talking is highlighted). `speakingEmails` is usually a single active speaker at a time.
  const { speakingEmails } = useActiveSpeaker({
    selfEmail,
    localStream,
    remoteStreams,
    muted,
  });

  const [display, setDisplay] = useState<'mini' | 'expanded' | 'fullscreen'>('mini');

  // Which presentation is PINNED as the stage hero when several people present at once (email, or
  // null = the first active presenter). Clicking a filmstrip screen-tile pins it; the other
  // presentations sit beside the participant tiles.
  const [pinnedScreen, setPinnedScreen] = useState<string | null>(null);

  // The expanded/fullscreen panel element — target for the native Fullscreen API.
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Toggle true full screen. Calls the native Fullscreen API from the click (a user gesture, required
  // by browsers); the panel ALSO fills the viewport via CSS (`inset-0`), so it still works if the API
  // is blocked. Pressing Esc / exiting native fullscreen is caught below and drops back to `expanded`.
  const toggleFullscreen = useCallback(() => {
    setDisplay((d) => {
      if (d === 'fullscreen') {
        if (typeof document !== 'undefined' && document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => {});
        }
        return 'expanded';
      }
      void panelRef.current?.requestFullscreen?.().catch(() => {});
      return 'fullscreen';
    });
  }, []);

  // Keep the display mode in sync when the user leaves native fullscreen via Esc or the browser UI.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onChange = () => {
      if (!document.fullscreenElement) setDisplay((d) => (d === 'fullscreen' ? 'expanded' : d));
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // Ring an org member into this huddle (Stage 2) — channel huddles only (a DM huddle is P2P and caps
  // at two). The action delivers an in-app invite message with an auto-join link; true = delivered.
  const canRing = ticket?.kind === 'channel' && !!conversationId && !!orgUsers;
  const handleRing = useCallback(
    async (email: string): Promise<boolean> => {
      if (!conversationId) return false;
      const result = await ringToHuddle(conversationId, email);
      return result.ok;
    },
    [conversationId],
  );

  // The call ended (I left, or the socket dropped a connected call) → close the dock. This is the SINGLE
  // close path, so leaving calls `leave()` only (never `onClose` directly) and the dock never
  // double-fires `onClose`.
  useEffect(() => {
    if (status === 'left') onClose();
  }, [status, onClose]);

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

  const connecting = status === 'connecting';
  const failed = status === 'failed';
  // Presenting (M3 + multi-presenter): EVERY participant with a live screen keeps a tile — the pinned
  // one (or the first, when nothing is pinned) is the stage hero; the rest are pinnable filmstrip
  // tiles beside the cameras. A second presenter therefore never overrides the first.
  const presenters = participants.filter((p) => p.screensharing && screenFor(p) != null);
  const presenter = presenters.find((p) => p.email === pinnedScreen) ?? presenters[0] ?? null;
  const otherPresenters = presenters.filter((p) => p.email !== presenter?.email);

  const infoTitle = conversationTitle
    ? conversationKind === 'channel'
      ? `Huddle in #${conversationTitle}`
      : `Huddle with ${conversationTitle}`
    : 'Huddle';

  const recBadge = recorder.isRecording && (
    <span className="absolute right-2 top-2 z-10 flex items-center gap-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white ring-1 ring-white/20">
      <span className="size-2 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
      REC {formatElapsed(recorder.elapsedSec)}
    </span>
  );

  // ── MINI: a small floating card — a strip of tiles + core controls (mute / camera / expand / leave).
  if (display === 'mini') {
    return (
      <div
        role="dialog"
        aria-label="Huddle"
        // No overflow-hidden here: the roster popover opens UPWARD past the widget's top edge and
        // overhangs its left border — clipping the container cut it off. Inner sections carry the
        // rounding instead so the corners still look right.
        className="fixed bottom-4 right-4 z-50 w-72 rounded-2xl border border-border bg-card shadow-xl"
      >
        <div className="relative flex items-center gap-1.5 overflow-x-auto scrollbar-soft rounded-t-2xl bg-zinc-900 p-2">
          {failed ? (
            <div className="flex h-20 w-full items-center justify-center px-2 text-center text-xs text-white/70">
              Huddle unavailable — try leaving and starting again.
            </div>
          ) : (
            participants.map((p) => (
              <div
                key={p.email}
                className={cn(
                  'relative flex h-20 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/40 ring-1 transition',
                  speakingEmails.has(p.email) && !p.muted
                    ? 'ring-2 ring-emerald-500'
                    : 'ring-white/10',
                )}
              >
                <ParticipantTile
                  participant={p}
                  speaking={speakingEmails.has(p.email)}
                  stream={streamFor(p)}
                  fill
                />
              </div>
            ))
          )}
          {connecting && (
            <span className="absolute left-2 top-2 z-10 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white/80">
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
              Connecting…
            </span>
          )}
          {recBadge}
        </div>
        <div className="flex items-center justify-between gap-1 rounded-b-2xl border-t border-border bg-accent/40 px-2 py-1.5">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={muted}
              aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
              onClick={toggleMute}
              className={cn('px-2', muted && 'border-destructive/40 text-destructive')}
            >
              {muted ? (
                <MicOff className="size-4" aria-hidden="true" />
              ) : (
                <Mic className="size-4" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!videoAvailable}
              aria-pressed={videoOn}
              aria-label={videoOn ? 'Turn camera off' : 'Turn camera on'}
              onClick={toggleVideo}
              className={cn('px-2', !videoOn && 'border-destructive/40 text-destructive')}
            >
              {videoOn ? (
                <Video className="size-4" aria-hidden="true" />
              ) : (
                <VideoOff className="size-4" aria-hidden="true" />
              )}
            </Button>
            <HuddleRosterButton
              participants={participants}
              speakingEmails={speakingEmails}
              orgUsers={canRing ? orgUsers : undefined}
              onRing={canRing ? handleRing : undefined}
            />
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Expand huddle"
              onClick={() => setDisplay('expanded')}
              className="px-2"
            >
              <Maximize2 className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              aria-label="Leave huddle"
              onClick={leave}
              className="px-2"
            >
              <PhoneOff className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ── EXPANDED: a large floating panel — the full video stage + every control, roster, copy-link.
  const cols = recordGridCols(participants.length);
  const rows = Math.max(1, Math.ceil(participants.length / cols));
  const stage = presenter ? (
    <div className="flex h-full w-full flex-col gap-2">
      <div className="min-h-0 flex-1">
        <ScreenTile
          presenterEmail={presenter.email}
          isSelf={presenter.email === selfEmail}
          stream={screenFor(presenter)}
        />
      </div>
      <div className="flex h-16 shrink-0 items-center gap-2 overflow-x-auto scrollbar-soft sm:h-20">
        {/* Other live presentations: pinnable — clicking swaps that share onto the stage. */}
        {otherPresenters.map((p) => (
          <button
            key={`screen-${p.email}`}
            type="button"
            onClick={() => setPinnedScreen(p.email)}
            aria-label={`Pin ${displayName(p.email)}'s presentation`}
            title="Pin this presentation"
            className="relative flex aspect-video h-full shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/40 p-0.5 ring-1 ring-white/10 transition hover:ring-2 hover:ring-primary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ScreenTile
              presenterEmail={p.email}
              isSelf={p.email === selfEmail}
              stream={screenFor(p)}
            />
            <span className="absolute right-1 top-1 z-10 rounded-full bg-black/70 p-1 text-white">
              <Pin className="size-3" aria-hidden="true" />
            </span>
          </button>
        ))}
        {participants.map((p) => (
          <div
            key={p.email}
            className="flex aspect-video h-full shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/40 p-0.5 ring-1 ring-white/10"
          >
            <ParticipantTile
              participant={p}
              speaking={speakingEmails.has(p.email)}
              stream={streamFor(p)}
              fill
            />
          </div>
        ))}
      </div>
    </div>
  ) : (
    <div
      className="grid h-full w-full gap-2"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
      }}
    >
      {participants.map((p) => (
        <div
          key={p.email}
          className={cn(
            'relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl bg-black/40 p-1 ring-1 transition',
            speakingEmails.has(p.email) && !p.muted ? 'ring-2 ring-emerald-500' : 'ring-white/10',
          )}
        >
          <ParticipantTile
            participant={p}
            speaking={speakingEmails.has(p.email)}
            stream={streamFor(p)}
            fill
          />
        </div>
      ))}
    </div>
  );

  const isFull = display === 'fullscreen';
  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Huddle"
      className={cn(
        // No overflow-hidden: the roster/device popovers open upward over the stage and must never be
        // clipped at the panel border. The stage + footer carry their own rounding/overflow instead.
        'z-50 flex flex-col bg-card',
        isFull
          ? 'fixed inset-0 z-[70] h-[100dvh] w-screen'
          : 'fixed bottom-4 right-4 h-[min(78vh,640px)] w-[min(720px,calc(100vw-2rem))] rounded-2xl border border-border shadow-2xl',
      )}
    >
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <span
          className={cn(
            'flex size-7 shrink-0 items-center justify-center rounded-full',
            failed ? 'bg-destructive/10 text-destructive' : 'bg-emerald-500/15 text-emerald-600',
          )}
        >
          {connecting ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Headphones className="size-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium leading-tight">{infoTitle}</p>
          <p className="text-xs text-muted-foreground">
            {statusLabel(status)} · {participants.length}{' '}
            {participants.length === 1 ? 'person' : 'people'}
          </p>
        </div>
        {conversationId && <CopyLinkButton conversationId={conversationId} />}
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={isFull ? 'Exit full screen' : 'Full screen'}
          onClick={toggleFullscreen}
          className="px-2"
        >
          {isFull ? (
            <Minimize className="size-4" aria-hidden="true" />
          ) : (
            <Maximize className="size-4" aria-hidden="true" />
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Minimize huddle"
          onClick={() => setDisplay('mini')}
          className="px-2"
        >
          <Minimize2 className="size-4" aria-hidden="true" />
        </Button>
      </header>

      <div className="relative min-h-0 flex-1 overflow-hidden bg-zinc-900 p-2 sm:p-3">
        {connecting ? (
          <div className="flex h-full items-center justify-center text-sm text-white/70">
            <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
            Connecting…
          </div>
        ) : failed ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center">
            <p className="text-sm font-medium text-white">Huddle unavailable</p>
            <p className="text-xs text-white/60">
              The connection dropped. Try leaving and starting the huddle again.
            </p>
          </div>
        ) : (
          stage
        )}
        {recBadge}
      </div>

      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-2 border-t border-border bg-accent/40 px-3 py-2',
          !isFull && 'rounded-b-2xl',
        )}
      >
        {/* The button sits at the footer's LEFT edge — anchor its popover left so it opens rightward
            INSIDE the panel (right-anchoring hung it past the panel border, where it was cut off). */}
        <HuddleRosterButton
          participants={participants}
          speakingEmails={speakingEmails}
          orgUsers={canRing ? orgUsers : undefined}
          onRing={canRing ? handleRing : undefined}
          align="left"
        />
        <HuddleControls
          muted={muted}
          onToggleMute={toggleMute}
          videoOn={videoOn}
          videoAvailable={videoAvailable}
          onToggleVideo={toggleVideo}
          screensharing={screensharing}
          onToggleScreenshare={toggleScreenshare}
          screenPaused={screenPaused}
          onStopPresentation={stopScreenshare}
          onContinuePresentation={continueScreenshare}
          onPresentSomethingElse={changeScreenshare}
          audioInputs={audioInputs}
          videoInputs={videoInputs}
          selectedMicId={selectedMicId}
          selectedCamId={selectedCamId}
          onSelectMic={selectMic}
          onSelectCam={selectCam}
          recording={recorder.isRecording}
          onToggleRecording={recorder.supported ? recorder.toggle : undefined}
          recordingLabel={recorder.isRecording ? formatElapsed(recorder.elapsedSec) : undefined}
          onLeave={leave}
        />
      </div>
    </div>
  );
}
