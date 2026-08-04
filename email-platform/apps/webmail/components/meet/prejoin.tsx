'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Input, Label, cn } from '@email-platform/ui';
import { Loader2, Mic, MicOff, Video, VideoOff } from 'lucide-react';

/** What the user chose on the pre-join screen, handed to the room to apply after connect. */
export interface PrejoinChoice {
  /** Guest display name; only meaningful when `askName` was set. */
  name?: string;
  micOn: boolean;
  camOn: boolean;
}

export interface PrejoinProps {
  /** The meeting's display title (falls back to the code). */
  title: string;
  /** The meeting code, shown under the title. */
  code: string;
  /** Ask for the joiner's name (outside guests) — the Meet "What's your name?" contract. */
  askName: boolean;
  /** True while the join request (ticket mint) is in flight — disables the button. */
  joining: boolean;
  /** A join failure to surface inline (bad code, server down…). */
  error?: string | null;
  onJoin: (choice: PrejoinChoice) => void;
}

/**
 * The Meet-style PRE-JOIN screen (huddle meetings): a live camera/mic preview with toggle buttons
 * on the left, and the join panel — name field for guests, "Join now" — on the right. The preview
 * owns its own `getUserMedia` stream and releases it the moment the user joins (the in-call engine
 * acquires its own); denied/absent devices degrade gracefully to an avatar tile, never an error
 * wall. Guests cannot join without a display name — they enter the roster as "Unverified".
 */
export function Prejoin({ title, code, askName, joining, error, onJoin }: PrejoinProps) {
  const [name, setName] = useState('');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [camAvailable, setCamAvailable] = useState(true);
  const [previewReady, setPreviewReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopPreview = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  // Acquire the preview stream once on mount; released on unmount and right before joining.
  useEffect(() => {
    let cancelled = false;
    const grab = async (): Promise<void> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCamAvailable(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: { width: 1280, height: 720 },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        setPreviewReady(true);
      } catch {
        // Camera denied/absent — retry audio-only so the mic toggle still reflects something real.
        try {
          const audio = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (cancelled) {
            audio.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = audio;
        } catch {
          // Nothing granted — the preview stays an avatar tile; joining is still possible.
        }
        setCamAvailable(false);
        setCamOn(false);
      }
    };
    void grab();
    return () => {
      cancelled = true;
      stopPreview();
    };
  }, [stopPreview]);

  // Bind the preview stream to the <video> element (srcObject is not an attribute).
  useEffect(() => {
    const el = videoRef.current;
    const stream = streamRef.current;
    if (!el) return;
    try {
      if (previewReady && camOn && stream) {
        if (el.srcObject !== stream) el.srcObject = stream;
        void el.play?.()?.catch(() => {});
      } else {
        el.srcObject = null;
      }
    } catch {
      // Best-effort — never break the pre-join screen over a media element quirk.
    }
  }, [previewReady, camOn]);

  const toggleMic = useCallback(() => {
    setMicOn((on) => {
      const next = !on;
      streamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
      return next;
    });
  }, []);

  const toggleCam = useCallback(() => {
    setCamOn((on) => {
      const next = !on;
      streamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = next;
      });
      return next;
    });
  }, []);

  const canJoin = !joining && (!askName || name.trim().length > 0);
  const join = useCallback(() => {
    if (!canJoin) return;
    stopPreview(); // Release the devices BEFORE the call engine grabs its own.
    onJoin({ ...(askName ? { name: name.trim() } : {}), micOn, camOn });
  }, [askName, camOn, canJoin, micOn, name, onJoin, stopPreview]);

  return (
    <div className="flex min-h-full w-full items-center justify-center p-4 sm:p-8">
      <div className="grid w-full max-w-4xl items-center gap-8 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {/* ── Camera/mic preview ─────────────────────────────────────────────── */}
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-zinc-900 shadow-lg ring-1 ring-border">
          {camOn && previewReady ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              aria-label="Camera preview"
              className="h-full w-full -scale-x-100 object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-white/70">
              <VideoOff className="size-8" aria-hidden="true" />
              <p className="text-sm">{camAvailable ? 'Camera is off' : 'No camera found'}</p>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-3">
            <Button
              type="button"
              size="sm"
              aria-pressed={!micOn}
              aria-label={micOn ? 'Turn microphone off' : 'Turn microphone on'}
              onClick={toggleMic}
              className={cn(
                'size-11 rounded-full border-0 p-0',
                micOn
                  ? 'bg-white/15 text-white hover:bg-white/25'
                  : 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
              )}
            >
              {micOn ? (
                <Mic className="size-5" aria-hidden="true" />
              ) : (
                <MicOff className="size-5" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!camAvailable}
              aria-pressed={!camOn}
              aria-label={camOn ? 'Turn camera off' : 'Turn camera on'}
              onClick={toggleCam}
              className={cn(
                'size-11 rounded-full border-0 p-0',
                camOn
                  ? 'bg-white/15 text-white hover:bg-white/25'
                  : 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
              )}
            >
              {camOn ? (
                <Video className="size-5" aria-hidden="true" />
              ) : (
                <VideoOff className="size-5" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>

        {/* ── Join panel ─────────────────────────────────────────────────────── */}
        <div className="flex flex-col items-center gap-4 text-center md:items-start md:text-left">
          <div>
            <h1 className="font-serif text-2xl leading-tight">{title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{code}</p>
          </div>
          {askName ? (
            <div className="w-full max-w-xs space-y-1.5 text-left">
              <Label htmlFor="guest-name">What&apos;s your name?</Label>
              <Input
                id="guest-name"
                value={name}
                autoFocus
                maxLength={60}
                placeholder="Your name"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') join();
                }}
              />
              <p className="text-xs text-muted-foreground">
                You&apos;ll join as a guest — people in the meeting will see you as unverified.
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Ready to join?</p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="button" size="lg" disabled={!canJoin} onClick={join} className="px-8">
            {joining ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                Joining…
              </>
            ) : (
              'Join now'
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
