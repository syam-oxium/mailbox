'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, cn } from '@email-platform/ui';
import { Check, Copy, Link2, Loader2, ShieldCheck, X } from 'lucide-react';
import { useHuddle } from '@app/app/mail/chats/huddle/use-huddle';
import {
  useHuddleRecorder,
  formatElapsed,
  recordGridCols,
} from '@app/app/mail/chats/huddle/use-huddle-recorder';
import { useActiveSpeaker } from '@app/app/mail/chats/huddle/use-active-speaker';
import { ParticipantTile } from '@app/app/mail/chats/huddle/participant-tile';
import { ScreenTile } from '@app/app/mail/chats/huddle/screen-tile';
import { HuddleControls } from '@app/app/mail/chats/huddle/huddle-controls';
import { HuddleRosterButton } from '@app/app/mail/chats/huddle/huddle-roster';
import type { HuddleTicket } from '@app/app/mail/chats/huddle/ticket-env';
import type { HuddleParticipantView } from '@app/app/mail/chats/huddle/use-huddle';
import { mintMeetingTicket } from '@app/app/mail/meet/actions';
import { Prejoin, type PrejoinChoice } from './prejoin';

export interface MeetingRoomProps {
  /** The meeting code (`abc-defg-hjk`). */
  code: string;
  /** Optional meeting title; the code stands in when absent. */
  title?: string;
  /**
   * Who is joining: a signed-in org `member` (ticket via the meet server action) or an outside
   * `guest` (name-gated ticket via the public `/api/meet/ticket` route, flagged unverified).
   */
  mode: 'member' | 'guest';
  /** The signed-in member's email; absent for guests (their synthetic identity comes with the ticket). */
  myEmail?: string;
}

type Phase = 'prejoin' | 'call' | 'left';

/** The guest-ticket response of `POST /api/meet/ticket`. */
interface GuestTicketResponse {
  ok: boolean;
  message?: string;
  guestEmail?: string;
  name?: string;
  ticket?: HuddleTicket;
}

/**
 * The standalone MEETING ROOM (Meet-style, huddle meetings plan): pre-join preview → full-page
 * call stage → "you left" screen. One component serves BOTH the signed-in member page
 * (`/mail/meet/<code>`) and the public guest page (`/meet/<code>`); only the ticket source and the
 * name gate differ. The media engine is the exact same `useHuddle` (+ SFU transport) the chat
 * huddle dock uses — a meeting is an ordinary `meeting:<code>` channel-kind huddle to the gateway.
 */
export function MeetingRoom({ code, title, mode, myEmail }: MeetingRoomProps) {
  const [phase, setPhase] = useState<Phase>('prejoin');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<HuddleTicket | null>(null);
  const [selfEmail, setSelfEmail] = useState<string>(myEmail ?? '');
  const [guestName, setGuestName] = useState<string | undefined>(undefined);
  const prefsRef = useRef<PrejoinChoice>({ micOn: true, camOn: true });

  const join = useCallback(
    async (choice: PrejoinChoice): Promise<void> => {
      setJoining(true);
      setJoinError(null);
      prefsRef.current = choice;
      try {
        if (mode === 'member') {
          const result = await mintMeetingTicket(code);
          if (!result.ok || !result.ticket) {
            setJoinError(result.message ?? 'Could not join the meeting.');
            return;
          }
          setTicket(result.ticket);
        } else {
          const res = await fetch('/api/meet/ticket', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code, name: choice.name ?? '' }),
          });
          const data = (await res.json()) as GuestTicketResponse;
          if (!data.ok || !data.ticket || !data.guestEmail) {
            setJoinError(data.message ?? 'Could not join the meeting.');
            return;
          }
          setSelfEmail(data.guestEmail);
          setGuestName(data.name);
          setTicket(data.ticket);
        }
        setPhase('call');
      } catch {
        setJoinError('Could not join the meeting. Check your connection and try again.');
      } finally {
        setJoining(false);
      }
    },
    [code, mode],
  );

  const onLeft = useCallback(() => {
    setTicket(null);
    setPhase('left');
  }, []);

  const displayTitle = title?.trim() || 'Meeting';

  if (phase === 'call' && ticket) {
    return (
      <MeetingStage
        code={code}
        title={displayTitle}
        myEmail={selfEmail}
        myName={guestName}
        guest={mode === 'guest'}
        ticket={ticket}
        initialPrefs={prefsRef.current}
        showSharePopup={mode === 'member'}
        onLeft={onLeft}
      />
    );
  }

  if (phase === 'left') {
    return (
      <div className="flex min-h-full w-full flex-col items-center justify-center gap-4 p-8 text-center">
        <h1 className="font-serif text-2xl">You left the meeting</h1>
        <p className="text-sm text-muted-foreground">{displayTitle}</p>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={() => setPhase('prejoin')}>
            Rejoin
          </Button>
          {mode === 'member' && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => window.location.assign('/mail/meet')}
            >
              Back to meetings
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <Prejoin
      title={displayTitle}
      code={code}
      askName={mode === 'guest'}
      joining={joining}
      error={joinError}
      onJoin={(choice) => void join(choice)}
    />
  );
}

interface MeetingStageProps {
  code: string;
  title: string;
  myEmail: string;
  myName?: string;
  guest: boolean;
  ticket: HuddleTicket;
  initialPrefs: PrejoinChoice;
  /** Show the "Your meeting's ready — share this link" card (members starting a meeting). */
  showSharePopup: boolean;
  onLeft: () => void;
}

/**
 * The in-call stage: header (title + code), the tile grid / presenter layout (same building blocks
 * as the huddle dock), the Meet-style share-link card while you're alone, and the control bar.
 * Mounted only while a ticket is live; `status === 'left'` hands control back to the parent.
 */
function MeetingStage({
  code,
  title,
  myEmail,
  myName,
  guest,
  ticket,
  initialPrefs,
  showSharePopup,
  onLeft,
}: MeetingStageProps) {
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
  } = useHuddle({ myEmail, ticket, myName, guest });

  const recorder = useHuddleRecorder({
    localStream,
    remoteStreams,
    localScreenStream,
    remoteScreenStreams,
  });

  const selfEmail = useMemo(() => myEmail.trim().toLowerCase(), [myEmail]);
  const { speakingEmails } = useActiveSpeaker({ selfEmail, localStream, remoteStreams, muted });
  const [pinnedScreen, setPinnedScreen] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(showSharePopup);
  const [copied, setCopied] = useState(false);

  // Apply the pre-join mic/cam choice ONCE when the engine connects (it starts unmuted+camera-on).
  const appliedPrefsRef = useRef(false);
  useEffect(() => {
    if (status !== 'connected' || appliedPrefsRef.current) return;
    appliedPrefsRef.current = true;
    if (!initialPrefs.micOn) toggleMute();
    if (!initialPrefs.camOn && videoAvailable) toggleVideo();
  }, [status, initialPrefs, toggleMute, toggleVideo, videoAvailable]);

  // The call ended (left, or the socket dropped) → hand back to the parent for the "left" screen.
  useEffect(() => {
    if (status === 'left') onLeft();
  }, [status, onLeft]);

  // The share card is an "invite people" nudge for whoever is alone — dismiss it once someone joins.
  useEffect(() => {
    if (participants.length > 1) setShareOpen(false);
  }, [participants.length]);

  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/meet/${code}` : `/meet/${code}`;
  const copyShareUrl = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked — leave the button idle rather than error.
    }
  }, [shareUrl]);

  const streamFor = useCallback(
    (p: HuddleParticipantView): MediaStream | null =>
      p.isSelf ? localStream : (remoteStreams.get(p.email) ?? null),
    [localStream, remoteStreams],
  );
  const screenFor = useCallback(
    (p: HuddleParticipantView): MediaStream | null =>
      p.isSelf ? localScreenStream : (remoteScreenStreams.get(p.email) ?? null),
    [localScreenStream, remoteScreenStreams],
  );

  const connecting = status === 'connecting';
  const failed = status === 'failed';
  const presenters = participants.filter((p) => p.screensharing && screenFor(p) != null);
  const presenter = presenters.find((p) => p.email === pinnedScreen) ?? presenters[0] ?? null;
  const otherPresenters = presenters.filter((p) => p.email !== presenter?.email);
  const cols = recordGridCols(participants.length);
  const rows = Math.max(1, Math.ceil(participants.length / cols));

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-zinc-950">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-2.5 text-white">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium leading-tight">{title}</p>
          <p className="text-xs text-white/50">{code}</p>
        </div>
        {guest && (
          <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-400">
            <ShieldCheck className="size-3" aria-hidden="true" />
            Joined as guest
          </span>
        )}
        {recorder.isRecording && (
          <span className="flex items-center gap-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white ring-1 ring-white/20">
            <span className="size-2 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
            REC {formatElapsed(recorder.elapsedSec)}
          </span>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Copy meeting link"
          onClick={() => void copyShareUrl()}
          className="gap-1.5 border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
        >
          {copied ? (
            <Check className="size-4 text-emerald-400" aria-hidden="true" />
          ) : (
            <Link2 className="size-4" aria-hidden="true" />
          )}
          {copied ? 'Copied' : 'Copy link'}
        </Button>
      </header>

      {/* ── Stage ──────────────────────────────────────────────────────────── */}
      <div className="relative min-h-0 flex-1 overflow-hidden p-2 sm:p-3">
        {connecting ? (
          <div className="flex h-full items-center justify-center text-sm text-white/70">
            <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
            Connecting…
          </div>
        ) : failed ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center">
            <p className="text-sm font-medium text-white">Meeting unavailable</p>
            <p className="text-xs text-white/60">
              The connection dropped. Leave and join the meeting again.
            </p>
          </div>
        ) : presenter ? (
          <div className="flex h-full w-full flex-col gap-2">
            <div className="min-h-0 flex-1">
              <ScreenTile
                presenterEmail={presenter.email}
                isSelf={presenter.email === selfEmail}
                stream={screenFor(presenter)}
              />
            </div>
            <div className="flex h-16 shrink-0 items-center gap-2 overflow-x-auto scrollbar-soft sm:h-20">
              {otherPresenters.map((p) => (
                <button
                  key={`screen-${p.email}`}
                  type="button"
                  onClick={() => setPinnedScreen(p.email)}
                  aria-label="Pin this presentation"
                  className="relative flex aspect-video h-full shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/40 p-0.5 ring-1 ring-white/10 transition hover:ring-2 hover:ring-primary/70"
                >
                  <ScreenTile
                    presenterEmail={p.email}
                    isSelf={p.email === selfEmail}
                    stream={screenFor(p)}
                  />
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
                  'relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl bg-zinc-900 p-1 ring-1 transition',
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
            ))}
          </div>
        )}

        {/* Meet-style "Your meeting's ready" share card — shown while you're the only one here. */}
        {shareOpen && status === 'connected' && (
          <div className="absolute bottom-4 left-4 z-10 w-72 rounded-2xl bg-card p-4 shadow-2xl ring-1 ring-border">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-medium">Your meeting&apos;s ready</p>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setShareOpen(false)}
                className="rounded-md p-0.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Share this link with people you want in the meeting — including guests outside your
              organisation.
            </p>
            <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-accent/60 px-2 py-1.5">
              <span className="min-w-0 flex-1 truncate text-xs">
                {shareUrl.replace(/^https?:\/\//, '')}
              </span>
              <button
                type="button"
                aria-label="Copy meeting link"
                onClick={() => void copyShareUrl()}
                className="rounded-md p-1 text-muted-foreground hover:bg-background hover:text-foreground"
              >
                {copied ? (
                  <Check className="size-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="size-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Guests who open the link enter their name before joining and appear as unverified.
            </p>
          </div>
        )}
      </div>

      {/* ── Controls ───────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-zinc-950 px-3 py-2">
        <HuddleRosterButton participants={participants} speakingEmails={speakingEmails} />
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
