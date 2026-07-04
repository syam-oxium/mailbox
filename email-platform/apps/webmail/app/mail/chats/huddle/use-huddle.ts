'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  HuddleSignalEnvelope,
  HuddleSignalType,
  WelcomePayload,
  PeerJoinedPayload,
  PeerLeftPayload,
  PeerMutedPayload,
  SdpPayload,
  IcePayload,
} from '@email-platform/huddle';
import type { HuddleTicket } from './actions';

/**
 * `use-huddle` — the M0 media engine (huddle plan §5.4). Owns exactly ONE `RTCPeerConnection` (M0 is
 * P2P: a huddle is 1:1 here; the SFU fan-out lands in M1) plus the `WebSocket` to the gateway, and
 * exposes a tiny surface the dock/controls render from: `{ status, participants, muted, speaking,
 * toggleMute, leave }`.
 *
 * SSR-safety is load-bearing: this module must import cleanly on the server (the webmail shell is a
 * server component tree), so it touches NO browser global at module scope — `navigator`, `window`,
 * `WebSocket`, `RTCPeerConnection` are all referenced ONLY inside effects/handlers that run in the
 * browser. The signaling wire is the ONE `@email-platform/huddle` envelope shared with the gateway.
 */

/** Where the hook is in its lifecycle, for the dock's join-bar vs active-call rendering. */
export type HuddleStatus = 'idle' | 'connecting' | 'connected' | 'failed' | 'left';

/** One roster entry the dock renders a tile for (identity + last-known remote mute state). */
export interface HuddleParticipantView {
  email: string;
  /** True when this remote peer has muted their mic (from `peer.muted`); always false for self. */
  muted: boolean;
  /** True for the signed-in user's own tile so the UI can label/style it. */
  isSelf: boolean;
}

/** What the caller (the dock) hands the hook once `mintHuddleTicket` has resolved. */
export interface UseHuddleArgs {
  /** The signed-in user's email — used for the deterministic-initiator tie-break (lower email offers). */
  myEmail: string;
  /** The signed ticket + `wsUrl`/`iceServers` from `mintHuddleTicket`; `null` keeps the hook idle. */
  ticket: HuddleTicket | null;
}

export interface UseHuddleResult {
  status: HuddleStatus;
  participants: HuddleParticipantView[];
  muted: boolean;
  /** True while the local mic is producing audio above the speaking threshold (drives the ring). */
  speaking: boolean;
  toggleMute: () => void;
  /** Leave the call: stop tracks, close the peer connection + socket, settle `status` to 'left'. */
  leave: () => void;
}

/** Speaking detection: RMS over the analyser floor above which the local ring lights up. */
const SPEAKING_RMS_THRESHOLD = 0.02;
/** How often (ms) we sample the analyser for the speaking indicator. */
const SPEAKING_POLL_MS = 200;

/** getUserMedia constraints — browser-native audio cleanup baseline (M4 upgrades the pipeline). */
const AUDIO_CONSTRAINTS: MediaStreamConstraints = {
  audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true },
};

/** Lowercase compare so the initiator tie-break is stable regardless of address casing. */
function isInitiator(myEmail: string, peerEmail: string): boolean {
  return myEmail.trim().toLowerCase() < peerEmail.trim().toLowerCase();
}

/**
 * Drive one huddle. Idle until `ticket` is non-null; then it opens the WS, grabs the mic, and (on the
 * first peer) negotiates a single P2P `RTCPeerConnection`. Everything is torn down on `leave()` and on
 * unmount. Kept side-effect-free at import time so the server render never touches a browser API.
 */
export function useHuddle({ myEmail, ticket }: UseHuddleArgs): UseHuddleResult {
  const [status, setStatus] = useState<HuddleStatus>('idle');
  const [participants, setParticipants] = useState<HuddleParticipantView[]>([]);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  // All browser handles live in refs so the single connect effect owns their whole lifecycle without
  // re-running on every state change (a re-negotiation must never be triggered by a mute toggle).
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const huddleIdRef = useRef<string | null>(null);
  const myEmailRef = useRef(myEmail);
  useEffect(() => {
    myEmailRef.current = myEmail;
  }, [myEmail]);

  /** Send a client→server envelope (join/mute/leave/signal.*). No-op if the socket isn't open. */
  const send = useCallback((type: HuddleSignalType, payload: unknown) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== ws.OPEN) return;
    // The gateway injects id/ts + huddleId on relay; the client only supplies type + payload.
    ws.send(JSON.stringify({ v: 1, type, payload }));
  }, []);

  /** Tear down every browser handle exactly once. Safe to call from unmount, leave, and error paths. */
  const teardown = useCallback(() => {
    if (speakingTimerRef.current) {
      clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (pcRef.current) {
      pcRef.current.ontrack = null;
      pcRef.current.onicecandidate = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onmessage = null;
      wsRef.current.onopen = null;
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      if (wsRef.current.readyState <= wsRef.current.OPEN) wsRef.current.close();
      wsRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.srcObject = null;
      audioElRef.current.remove();
      audioElRef.current = null;
    }
    huddleIdRef.current = null;
    setSpeaking(false);
  }, []);

  const leave = useCallback(() => {
    send('leave', {});
    teardown();
    setStatus('left');
    setParticipants([]);
  }, [send, teardown]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      const track = localStreamRef.current?.getAudioTracks()[0];
      if (track) track.enabled = !next;
      send('mute', { muted: next });
      // Reflect our own mute on our roster tile immediately (peers get the `mute` relay).
      setParticipants((rows) => rows.map((r) => (r.isSelf ? { ...r, muted: next } : r)));
      return next;
    });
  }, [send]);

  // The one connect effect: runs when a ticket arrives, tears everything down when it changes/unmounts.
  useEffect(() => {
    if (!ticket) return;
    let cancelled = false;
    setStatus('connecting');

    /** Attach the local mic to the (already-created) peer connection and start speaking detection. */
    const attachLocalAudio = (stream: MediaStream, pc: RTCPeerConnection): void => {
      for (const track of stream.getAudioTracks()) pc.addTrack(track, stream);
      startSpeakingDetection(stream);
    };

    /** Watch the local mic RMS and light the speaking ring; skipped if Web Audio is unavailable. */
    const startSpeakingDetection = (stream: MediaStream): void => {
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.frequencyBinCount);
      speakingTimerRef.current = setInterval(() => {
        analyser.getByteTimeDomainData(buffer);
        let sumSquares = 0;
        for (const sample of buffer) {
          const centered = sample / 128 - 1;
          sumSquares += centered * centered;
        }
        const rms = Math.sqrt(sumSquares / buffer.length);
        const track = localStreamRef.current?.getAudioTracks()[0];
        setSpeaking(!!track?.enabled && rms > SPEAKING_RMS_THRESHOLD);
      }, SPEAKING_POLL_MS);
    };

    /** Lazily build the single peer connection: wire ICE trickle + remote-track attachment. */
    const ensurePeer = (): RTCPeerConnection => {
      if (pcRef.current) return pcRef.current;
      const pc = new RTCPeerConnection({ iceServers: ticket.iceServers });
      pc.onicecandidate = (e) => {
        if (e.candidate) send('signal.ice', { candidate: e.candidate.toJSON() });
      };
      pc.ontrack = (e) => {
        const [remoteStream] = e.streams;
        if (remoteStream) attachRemoteStream(remoteStream);
      };
      pc.onconnectionstatechange = () => {
        if (cancelled) return;
        if (pc.connectionState === 'connected') setStatus('connected');
        else if (pc.connectionState === 'failed') setStatus('failed');
      };
      const stream = localStreamRef.current;
      if (stream) attachLocalAudio(stream, pc);
      pcRef.current = pc;
      return pc;
    };

    /** Attach the remote peer's audio to a hidden autoplay <audio>, created lazily on first track. */
    const attachRemoteStream = (remoteStream: MediaStream): void => {
      let el = audioElRef.current;
      if (!el) {
        el = document.createElement('audio');
        el.autoplay = true;
        el.setAttribute('data-huddle-remote', 'true');
        document.body.appendChild(el);
        audioElRef.current = el;
      }
      el.srcObject = remoteStream;
      el.play().catch(() => {});
    };

    /** The deterministic initiator (lower email) creates + sends the SDP offer once a peer appears. */
    const maybeOffer = async (peerEmail: string): Promise<void> => {
      if (!isInitiator(myEmailRef.current, peerEmail)) return;
      const pc = ensurePeer();
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      send('signal.offer', { sdp: offer.sdp ?? '' });
    };

    /** Apply an inbound SDP offer and answer it (the non-initiator side of negotiation). */
    const onOffer = async (sdp: string): Promise<void> => {
      const pc = ensurePeer();
      await pc.setRemoteDescription({ type: 'offer', sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      send('signal.answer', { sdp: answer.sdp ?? '' });
    };

    /** Merge/replace a roster entry immutably; self rows keep the local mute state. */
    const upsertParticipant = (email: string, isSelf: boolean, remoteMuted = false): void => {
      setParticipants((rows) => {
        const key = email.trim().toLowerCase();
        if (rows.some((r) => r.email === key)) return rows;
        return [...rows, { email: key, isSelf, muted: isSelf ? false : remoteMuted }];
      });
    };

    const onMessage = (raw: MessageEvent): void => {
      let env: HuddleSignalEnvelope;
      try {
        env = JSON.parse(String(raw.data)) as HuddleSignalEnvelope;
      } catch {
        return; // ignore malformed frames — the gateway only ever sends JSON envelopes
      }
      if (env.huddleId) huddleIdRef.current = env.huddleId;
      switch (env.type) {
        case 'welcome': {
          const p = env.payload as WelcomePayload;
          upsertParticipant(myEmailRef.current, true);
          for (const peer of p.peers) {
            upsertParticipant(peer.userEmail, false);
            void maybeOffer(peer.userEmail);
          }
          break;
        }
        case 'peer.joined': {
          const p = env.payload as PeerJoinedPayload;
          upsertParticipant(p.userEmail, false);
          void maybeOffer(p.userEmail);
          break;
        }
        case 'peer.left': {
          const p = env.payload as PeerLeftPayload;
          const key = p.userEmail.trim().toLowerCase();
          setParticipants((rows) => rows.filter((r) => r.email !== key));
          break;
        }
        case 'peer.muted': {
          const p = env.payload as PeerMutedPayload;
          const key = p.userEmail.trim().toLowerCase();
          setParticipants((rows) =>
            rows.map((r) => (r.email === key && !r.isSelf ? { ...r, muted: p.muted } : r)),
          );
          break;
        }
        case 'signal.offer':
          void onOffer((env.payload as SdpPayload).sdp);
          break;
        case 'signal.answer':
          void pcRef.current?.setRemoteDescription({
            type: 'answer',
            sdp: (env.payload as SdpPayload).sdp,
          });
          break;
        case 'signal.ice': {
          const candidate = (env.payload as IcePayload).candidate;
          if (candidate) {
            void pcRef.current?.addIceCandidate(candidate as RTCIceCandidateInit).catch(() => {});
          }
          break;
        }
        case 'error':
          setStatus('failed');
          break;
        default:
          break;
      }
    };

    /** Grab the mic, then open the socket and announce `join`. Ordering: media first so the offer can
     * add tracks synchronously once a peer arrives. */
    const start = async (): Promise<void> => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(AUDIO_CONSTRAINTS);
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
      } catch {
        if (!cancelled) setStatus('failed');
        return;
      }
      const ws = new WebSocket(`${ticket.wsUrl}?token=${encodeURIComponent(ticket.token)}`);
      wsRef.current = ws;
      ws.onopen = () => send('join', {});
      ws.onmessage = onMessage;
      ws.onerror = () => {
        if (!cancelled) setStatus('failed');
      };
      ws.onclose = () => {
        // A socket close mid-call settles a connected huddle to 'left'; a pre-connect close stays put
        // (an error path already set 'failed'). Read status via the functional updater to stay stable.
        if (!cancelled) setStatus((s) => (s === 'connected' ? 'left' : s));
      };
    };

    void start();

    return () => {
      cancelled = true;
      teardown();
    };
    // Keyed on the ticket (a new ticket is a new call) plus the stable `send`/`teardown`. Status is
    // read via functional updaters, never captured, so this effect never re-negotiates on a re-render.
  }, [ticket, send, teardown]);

  return { status, participants, muted, speaking, toggleMute, leave };
}
