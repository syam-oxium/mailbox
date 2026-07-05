'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Voice-note recorder hook (§ chat-attachments-whatsapp-plan Feature B). Owns the whole browser-native
 * capture pipeline — `getUserMedia` → `MediaRecorder` (+ an `AudioContext`/`AnalyserNode` for the live
 * waveform) — and, on stop, finalizes an `audio/webm|mp4|ogg` blob with a computed duration + a
 * downsampled static waveform. Zero paid APIs.
 *
 * SSR-safe: every browser global is touched only inside handlers/effects, never at module scope. Teardown
 * is centralized in `end()` and also runs from a `useEffect` cleanup, so an unmount mid-record can never
 * leak the mic (the OS recording indicator) or an open `AudioContext`.
 */

export type RecorderStatus = 'idle' | 'recording' | 'error';

export interface RecordedVoice {
  blob: Blob;
  /** The bare content-type (no `;codecs=`), matching the upload allowlist. */
  contentType: string;
  durationMs: number;
  waveform: number[];
}

export interface UseVoiceRecorder {
  status: RecorderStatus;
  elapsedMs: number;
  /** Rolling recent peaks (0..1) for the animated recording bar. */
  liveWaveform: number[];
  error: string | null;
  start: () => Promise<void>;
  cancel: () => void;
  /** Stop + finalize; resolves null when the clip was shorter than the minimum. */
  stop: () => Promise<RecordedVoice | null>;
}

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

const MIN_DURATION_MS = 300;
const MAX_DURATION_MS = 5 * 60 * 1000;
const FINAL_WAVEFORM_SAMPLES = 48;
const LIVE_WAVEFORM_SAMPLES = 40;

/** Whether this browser can record a voice note (feature-detect; SSR-safe — guards `window`/globals). */
export function voiceRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    MIME_CANDIDATES.some((m) => {
      try {
        return MediaRecorder.isTypeSupported(m);
      } catch {
        return false;
      }
    })
  );
}

function pickMime(): string {
  for (const m of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* ignore */
    }
  }
  return '';
}

/** Average `peaks` down to `count` evenly-spaced buckets in 0..1 for the static waveform. */
function downsample(peaks: number[], count: number): number[] {
  if (peaks.length === 0) return [];
  const out: number[] = [];
  const bucket = peaks.length / count;
  for (let i = 0; i < count; i += 1) {
    const start = Math.floor(i * bucket);
    const end = Math.max(start + 1, Math.floor((i + 1) * bucket));
    let sum = 0;
    let n = 0;
    for (let j = start; j < end && j < peaks.length; j += 1) {
      sum += peaks[j]!;
      n += 1;
    }
    out.push(n > 0 ? Math.min(1, sum / n) : 0);
  }
  return out;
}

export function useVoiceRecorder(): UseVoiceRecorder {
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [liveWaveform, setLiveWaveform] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const peaksRef = useRef<number[]>([]);
  const startedAtRef = useRef<number>(0);
  const mimeRef = useRef<string>('');
  const liveRef = useRef<number[]>([]);

  /** Stop + release EVERYTHING (recorder, mic tracks, audio context, RAF). Safe to call repeatedly. */
  const end = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
    }
    recorderRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close().catch(() => {});
    }
    audioCtxRef.current = null;
    analyserRef.current = null;
  }, []);

  useEffect(() => end, [end]);

  const tick = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const buf = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(buf);
    let peak = 0;
    for (let i = 0; i < buf.length; i += 1) {
      peak = Math.max(peak, Math.abs(buf[i]! - 128) / 128);
    }
    peaksRef.current.push(peak);
    const live = [...liveRef.current, peak].slice(-LIVE_WAVEFORM_SAMPLES);
    liveRef.current = live;
    setLiveWaveform(live);
    const elapsed = performance.now() - startedAtRef.current;
    setElapsedMs(elapsed);
    if (elapsed >= MAX_DURATION_MS) {
      // Auto-stop at the cap; the bar's Send handler will pick up the finalized blob.
      recorderRef.current?.stop();
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (!voiceRecordingSupported()) {
      setError('Recording is not supported in this browser.');
      setStatus('error');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError('Microphone access was denied.');
      setStatus('error');
      return;
    }
    streamRef.current = stream;
    const mime = pickMime();
    mimeRef.current = mime;
    chunksRef.current = [];
    peaksRef.current = [];
    liveRef.current = [];
    setLiveWaveform([]);
    setElapsedMs(0);

    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorderRef.current = rec;

    try {
      const AudioCtx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      analyserRef.current = analyser;
    } catch {
      // Waveform is best-effort; recording still works without the analyser.
    }

    startedAtRef.current = performance.now();
    rec.start();
    setStatus('recording');
    rafRef.current = requestAnimationFrame(tick);
  }, [tick]);

  const stop = useCallback((): Promise<RecordedVoice | null> => {
    return new Promise((resolve) => {
      const rec = recorderRef.current;
      const durationMs = performance.now() - startedAtRef.current;
      if (!rec) {
        end();
        setStatus('idle');
        resolve(null);
        return;
      }
      const finalize = () => {
        const bare = (mimeRef.current || 'audio/webm').split(';')[0]!;
        const blob = new Blob(chunksRef.current, { type: bare });
        const waveform = downsample(peaksRef.current, FINAL_WAVEFORM_SAMPLES);
        end();
        setStatus('idle');
        if (durationMs < MIN_DURATION_MS || blob.size === 0) {
          resolve(null);
          return;
        }
        resolve({ blob, contentType: bare, durationMs: Math.round(durationMs), waveform });
      };
      if (rec.state === 'inactive') finalize();
      else {
        rec.onstop = finalize;
        try {
          rec.stop();
        } catch {
          finalize();
        }
      }
    });
  }, [end]);

  const cancel = useCallback(() => {
    chunksRef.current = [];
    peaksRef.current = [];
    end();
    setStatus('idle');
    setElapsedMs(0);
    setLiveWaveform([]);
  }, [end]);

  return { status, elapsedMs, liveWaveform, error, start, cancel, stop };
}
