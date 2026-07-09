'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Above this RMS level (0..1 of the audio waveform) a participant is treated as "speaking". Voice peaks
 * well above room noise, so a modest floor separates talking from a quiet mic without false positives.
 */
export const SPEAKING_THRESHOLD = 0.045;

export interface ActiveSpeakerState {
  /** The single loudest currently-speaking participant (by normalized email), or null when silent. */
  activeSpeaker: string | null;
  /** Everyone currently over the speaking threshold (for per-tile "speaking" rings). */
  speakingEmails: ReadonlySet<string>;
}

/**
 * PURE: given each participant's current audio level (0..1), decide who is speaking (>= threshold) and
 * which one is loudest (the "active speaker"). Exported for unit tests — the Web-Audio metering that
 * feeds it can't run in jsdom.
 */
export function pickActiveSpeaker(
  levels: ReadonlyMap<string, number>,
  threshold: number = SPEAKING_THRESHOLD,
): { active: string | null; speaking: string[] } {
  let active: string | null = null;
  let max = threshold;
  const speaking: string[] = [];
  for (const [email, level] of levels) {
    if (level >= threshold) speaking.push(email);
    if (level > max) {
      max = level;
      active = email;
    }
  }
  return { active, speaking };
}

interface AnalyzerNode {
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  data: Uint8Array<ArrayBuffer>;
}

/** RMS of the analyser's time-domain waveform, normalized to 0..1 (128 = silence midpoint). */
function levelOf(node: AnalyzerNode): number {
  node.analyser.getByteTimeDomainData(node.data);
  let sum = 0;
  for (let i = 0; i < node.data.length; i += 1) {
    const v = (node.data[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / node.data.length);
}

export interface UseActiveSpeakerOptions {
  /** The signed-in user's normalized email (so self can be metered + excluded when muted). */
  selfEmail: string;
  /** The local mic+camera stream (metered only while the mic is live and unmuted). */
  localStream: MediaStream | null;
  /** Remote peers' streams keyed by normalized email (each metered for its audio level). */
  remoteStreams: Map<string, MediaStream>;
  /** When the local mic is muted, self is never the active speaker. */
  muted: boolean;
}

/**
 * Continuously meters every participant's audio and surfaces the active speaker + the set of everyone
 * talking, so the dock can highlight the person speaking (and show only them in the mini view). One
 * private `AudioContext` taps each `MediaStream` with an `AnalyserNode` — it never consumes the stream,
 * so playback and recording are unaffected. SSR/jsdom-safe: if Web Audio is unavailable it returns a
 * quiet state and does nothing. Fully self-cleaning on unmount.
 */
export function useActiveSpeaker(opts: UseActiveSpeakerOptions): ActiveSpeakerState {
  const [state, setState] = useState<ActiveSpeakerState>({
    activeSpeaker: null,
    speakingEmails: new Set<string>(),
  });

  // Keep the newest inputs available to the polling loop without restarting it every render.
  const inputsRef = useRef(opts);
  useEffect(() => {
    inputsRef.current = opts;
  }, [opts]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;

    let ctx: AudioContext;
    try {
      ctx = new AudioCtor();
    } catch {
      return;
    }

    const nodes = new Map<string, AnalyzerNode>();
    let lastActive: string | null = null;
    let lastKey = '';

    const ensure = (email: string, stream: MediaStream) => {
      if (nodes.has(email)) return;
      if (stream.getAudioTracks().length === 0) return;
      try {
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        nodes.set(email, {
          source,
          analyser,
          data: new Uint8Array(new ArrayBuffer(analyser.fftSize)),
        });
      } catch {
        // The stream may already be bound to another graph node — skip metering it.
      }
    };
    const drop = (email: string) => {
      const node = nodes.get(email);
      if (!node) return;
      try {
        node.source.disconnect();
      } catch {
        /* noop */
      }
      nodes.delete(email);
    };

    const tick = () => {
      const { selfEmail, localStream, remoteStreams, muted } = inputsRef.current;
      const wanted = new Set<string>();
      if (localStream && !muted) {
        wanted.add(selfEmail);
        ensure(selfEmail, localStream);
      }
      for (const [email, stream] of remoteStreams) {
        wanted.add(email);
        ensure(email, stream);
      }
      for (const email of [...nodes.keys()]) if (!wanted.has(email)) drop(email);

      const levels = new Map<string, number>();
      for (const [email, node] of nodes) levels.set(email, levelOf(node));
      const { active, speaking } = pickActiveSpeaker(levels);

      // Only re-render when the highlighted set actually changes (voice crosses the threshold a few
      // times a second, not every poll) — keeps the tiles from thrashing.
      const key = speaking.slice().sort().join(',');
      if (active !== lastActive || key !== lastKey) {
        lastActive = active;
        lastKey = key;
        setState({ activeSpeaker: active, speakingEmails: new Set(speaking) });
      }
    };

    const id = window.setInterval(tick, 120);
    return () => {
      window.clearInterval(id);
      for (const email of [...nodes.keys()]) drop(email);
      try {
        void ctx.close();
      } catch {
        /* noop */
      }
    };
  }, []);

  return state;
}
