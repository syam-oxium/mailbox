'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  HuddleSignalEnvelope,
  HuddleSignalType,
  HuddleMediaKind,
  WelcomePayload,
  PeerJoinedPayload,
  PeerLeftPayload,
  PeerMutedPayload,
  PeerVideoPayload,
  PeerScreensharePayload,
  SdpPayload,
  IcePayload,
} from '@email-platform/huddle';
import type { HuddleTicket } from './actions';
import { createSfuSession, type SfuSession, type SfuSource } from './use-sfu-transport';

/**
 * `use-huddle` — the huddle media engine (huddle plan §5.4, §6, §7). It branches on the huddle KIND
 * (from the minted ticket) to select the media path, preserving the working 1:1 exactly:
 *
 *   - a `dm` huddle keeps the M0/M2 P2P path UNCHANGED: exactly ONE `RTCPeerConnection`, deterministic
 *     initiator, offer/answer/ice relayed through the gateway, tracks added up front.
 *   - a `channel` huddle uses the mediasoup SFU (§6): NO `RTCPeerConnection` — instead a `Device` +
 *     send/recv `WebRtcTransport`s produce the local tracks and consume each remote producer. That
 *     lifecycle lives in `use-sfu-transport`; the hook feeds it every inbound SFU envelope and maps
 *     `newProducer`/`producerClosed`/`peer.left` onto the SAME `remoteStreams`/`participants` state the
 *     M2 grid + tiles already render. There is no mid-call P2P↔SFU upgrade — the kind is fixed at join.
 *
 * Both paths share the `WebSocket` to the gateway and expose one surface the dock/controls render from:
 * `{ status, participants, muted, videoOn, speaking, localStream, remoteStreams, toggleMute,
 * toggleVideo, leave }`.
 *
 * M2 adds video over the SAME peer connection: `getUserMedia` requests audio AND video up front, both
 * tracks are added at setup so the single offer/answer negotiates once, and toggling the camera flips
 * the local video `track.enabled` (like mute flips audio) — NO SDP renegotiation. Video defaults ON
 * (Slack default); "audio-only mode" is video off. If the camera is absent/denied we fall back to
 * audio-only gracefully and mark video unavailable — the huddle never crashes.
 *
 * SSR-safety is load-bearing: this module must import cleanly on the server (the webmail shell is a
 * server component tree), so it touches NO browser global at module scope — `navigator`, `window`,
 * `WebSocket`, `RTCPeerConnection` are all referenced ONLY inside effects/handlers that run in the
 * browser. The signaling wire is the ONE `@email-platform/huddle` envelope shared with the gateway.
 */

/** Where the hook is in its lifecycle, for the dock's join-bar vs active-call rendering. */
export type HuddleStatus = 'idle' | 'connecting' | 'connected' | 'failed' | 'left';

/** One roster entry the dock renders a tile for (identity + last-known remote mute/video state). */
export interface HuddleParticipantView {
  email: string;
  /**
   * Display name carried on the wire for identities the directory cannot resolve — meeting GUESTS
   * with a synthetic `@guest.meet` address. Absent for org members (the UI derives their name).
   */
  name?: string;
  /** True when this participant joined as an unverified outside guest (meetings only). */
  guest?: boolean;
  /** True when this remote peer has muted their mic (from `peer.muted`); always false for self. */
  muted: boolean;
  /**
   * True when this participant's camera is ON. For self it tracks the local `videoOn` toggle; for a
   * peer it tracks the last `peer.video` broadcast. Drives the camera-off indicator + whether the
   * tile renders a `<video>` (paired with the participant's stream) or the avatar-on-gradient.
   */
  video: boolean;
  /**
   * True when this participant is presenting their screen (M3). For self it tracks the local
   * `screensharing` toggle; for a peer it tracks the last `peer.screenshare` broadcast. Drives the
   * presenting badge on the tile and the dock's pivot to the large-presenting-tile layout.
   */
  screensharing: boolean;
  /** True for the signed-in user's own tile so the UI can label/style it. */
  isSelf: boolean;
}

/** What the caller (the dock) hands the hook once `mintHuddleTicket` has resolved. */
export interface UseHuddleArgs {
  /** The signed-in user's email — used for the deterministic-initiator tie-break (lower email offers). */
  myEmail: string;
  /** The signed ticket + `wsUrl`/`iceServers` from `mintHuddleTicket`; `null` keeps the hook idle. */
  ticket: HuddleTicket | null;
  /** The local user's display name for their own tile — set for meeting GUESTS (synthetic email). */
  myName?: string;
  /** True when the local user joined as an unverified meeting guest. */
  guest?: boolean;
}

export interface UseHuddleResult {
  status: HuddleStatus;
  participants: HuddleParticipantView[];
  muted: boolean;
  /** True while the local camera is enabled (Slack default ON). Ignored when `videoAvailable` is false. */
  videoOn: boolean;
  /** False when `getUserMedia` could not grab a camera (absent/denied) — the toggle is then disabled. */
  videoAvailable: boolean;
  /** True while the local mic is producing audio above the speaking threshold (drives the ring). */
  speaking: boolean;
  /** The local audio+video `MediaStream` (or null before the mic is grabbed) — for the self-view tile. */
  localStream: MediaStream | null;
  /** Remote peers' streams keyed by normalized `userEmail` — for the peer video tiles. */
  remoteStreams: Map<string, MediaStream>;
  /** True while THIS user is presenting their screen (M3). */
  screensharing: boolean;
  /** The local screen-capture `MediaStream` (or null when not presenting) — for the self presenting tile. */
  localScreenStream: MediaStream | null;
  /** Remote peers' SCREEN streams keyed by normalized `userEmail` (M3) — for the presenting tile. */
  remoteScreenStreams: Map<string, MediaStream>;
  toggleMute: () => void;
  /** Flip the local camera track on/off (no renegotiation) + relay the state to the peer. No-op if unavailable. */
  toggleVideo: () => void;
  /**
   * Start/stop presenting the local screen (M3). On enable it calls `getDisplayMedia`; for a DM it
   * swaps the outgoing camera sender's track for the screen track (`replaceTrack`, no renegotiation),
   * for a channel it produces a separate screen producer. Stopping (or the browser's native "Stop
   * sharing") restores the camera and relays `screenshare{on:false}`.
   */
  toggleScreenshare: () => void;
  /**
   * True while our presentation is PAUSED (frames withheld, capture kept alive). Set automatically when
   * another participant starts presenting — their share takes the stage instead of silently overriding
   * ours — and cleared by `continueScreenshare`/`stopScreenshare`/`changeScreenshare`.
   */
  screenPaused: boolean;
  /** Stop presenting entirely (the paused menu's "Stop presentation"). Idempotent. */
  stopScreenshare: () => void;
  /** Resume a paused presentation — BOTH shares are then live and viewers can pin either one. */
  continueScreenshare: () => void;
  /** Re-open the browser's picker and switch the share to the newly chosen surface (no renegotiation). */
  changeScreenshare: () => void;
  /** Available microphone inputs (labels populated once permission is granted) for the source picker. */
  audioInputs: MediaDeviceInfo[];
  /** Available camera inputs for the source picker. */
  videoInputs: MediaDeviceInfo[];
  /** The `deviceId` of the mic currently in use (`''` before media is up). */
  selectedMicId: string;
  /** The `deviceId` of the camera currently in use. */
  selectedCamId: string;
  /** Switch the live microphone to `deviceId` (re-acquires + replaceTrack; graceful no-op on failure). */
  selectMic: (deviceId: string) => void;
  /** Switch the live camera to `deviceId`. */
  selectCam: (deviceId: string) => void;
  /** Leave the call: stop tracks, close the peer connection + socket, settle `status` to 'left'. */
  leave: () => void;
}

/** Speaking detection: RMS over the analyser floor above which the local ring lights up. */
const SPEAKING_RMS_THRESHOLD = 0.02;
/** How often (ms) we sample the analyser for the speaking indicator. */
const SPEAKING_POLL_MS = 200;

/** Browser-native audio cleanup baseline (M4 upgrades the pipeline). Shared by both constraint sets. */
const AUDIO_ONLY: MediaTrackConstraints = {
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: true,
};

/** M2 getUserMedia constraints — audio AND video up front so the single offer negotiates both once. */
const AV_CONSTRAINTS: MediaStreamConstraints = {
  audio: AUDIO_ONLY,
  video: { width: 1280, height: 720 },
};

/** Fallback when the camera is absent/denied: retry audio-only so the huddle never crashes. */
const AUDIO_CONSTRAINTS: MediaStreamConstraints = { audio: AUDIO_ONLY };

/** M3 getDisplayMedia constraints — video only; the browser owns the surface picker + native stop bar. */
const SCREEN_CONSTRAINTS: DisplayMediaStreamOptions = { video: true };

/** Lowercase compare so the initiator tie-break is stable regardless of address casing. */
function isInitiator(myEmail: string, peerEmail: string): boolean {
  return myEmail.trim().toLowerCase() < peerEmail.trim().toLowerCase();
}

/**
 * Drive one huddle. Idle until `ticket` is non-null; then it opens the WS, grabs the mic, and (on the
 * first peer) negotiates a single P2P `RTCPeerConnection`. Everything is torn down on `leave()` and on
 * unmount. Kept side-effect-free at import time so the server render never touches a browser API.
 */
export function useHuddle({ myEmail, ticket, myName, guest }: UseHuddleArgs): UseHuddleResult {
  const [status, setStatus] = useState<HuddleStatus>('idle');
  const [participants, setParticipants] = useState<HuddleParticipantView[]>([]);
  const [muted, setMuted] = useState(false);
  const [videoOn, setVideoOn] = useState(true);
  const [videoAvailable, setVideoAvailable] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [screensharing, setScreensharing] = useState(false);
  const [screenPaused, setScreenPaused] = useState(false);
  // Ref mirror so the (long-lived) socket handler can read/flip pause state without re-subscribing.
  const screenPausedRef = useRef(false);
  // The local + remote streams are state (not refs) so the tiles re-render when they attach/detach.
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Map<string, MediaStream>>(() => new Map());
  // The local screen-capture stream + each peer's remote screen stream (M3) — separate from the
  // camera streams above so a shared screen is its OWN large presenting tile in the dock.
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteScreenStreams, setRemoteScreenStreams] = useState<Map<string, MediaStream>>(
    () => new Map(),
  );
  // Device pickers (§ camera/mic source selection). Labels are only populated by the browser AFTER
  // getUserMedia grants permission, so we enumerate once the local stream is up. Switching re-acquires
  // the chosen device and swaps it into the live sender/producer via `replaceTrack` — no renegotiation,
  // no visible interruption. Empty ids = "system default".
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [selectedCamId, setSelectedCamId] = useState<string>('');

  // All browser handles live in refs so the single connect effect owns their whole lifecycle without
  // re-running on every state change (a re-negotiation must never be triggered by a mute toggle).
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  // The active screen-capture stream while presenting (M3); null when not sharing. Kept in a ref so the
  // stable `toggleScreenshare` + the native "Stop sharing" handler own its whole lifecycle.
  const screenStreamRef = useRef<MediaStream | null>(null);
  // True while THIS call is live (set when the connect effect starts, cleared at the top of teardown).
  // The screen-share picker is modal and can sit open for seconds; after its await resolves we check
  // this so a capture started after the user already left is stopped instead of leaking indefinitely.
  const liveRef = useRef(false);
  // True for a CHANNEL huddle (mirrors the effect's `isChannel`), so the stable screenshare toggle
  // picks the SFU producer path vs the DM `replaceTrack` path without capturing the effect closure.
  const isChannelRef = useRef(false);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const huddleIdRef = useRef<string | null>(null);
  // The single 1:1 peer's normalized email, so `ontrack` can key the remote stream by who it's from.
  const peerEmailRef = useRef<string | null>(null);
  // The mediasoup SFU session for a CHANNEL huddle (null for a DM — the P2P path never builds one).
  const sfuRef = useRef<SfuSession | null>(null);
  // A ref mirror of `remoteStreams` so the SFU audio-bind microtask reads the latest stream without
  // re-subscribing (state closures would be stale by the time the deferred play() runs).
  const remoteStreamsRef = useRef(remoteStreams);
  useEffect(() => {
    remoteStreamsRef.current = remoteStreams;
  }, [remoteStreams]);
  const myEmailRef = useRef(myEmail);
  useEffect(() => {
    myEmailRef.current = myEmail;
  }, [myEmail]);
  // The local user's own name/guest extras for their self roster row (meeting guests only).
  const selfExtrasRef = useRef<{ name?: string; guest?: boolean }>({ name: myName, guest });
  useEffect(() => {
    selfExtrasRef.current = { name: myName, guest };
  }, [myName, guest]);
  // Mirror `videoAvailable` in a ref so the stable `toggleVideo` reads it without re-creating.
  const videoAvailableRef = useRef(videoAvailable);
  useEffect(() => {
    videoAvailableRef.current = videoAvailable;
  }, [videoAvailable]);
  // Mirror mute/camera state so a device switch can preserve the muted/off intent on the NEW track.
  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);
  const videoOnRef = useRef(videoOn);
  useEffect(() => {
    videoOnRef.current = videoOn;
  }, [videoOn]);

  /**
   * Send a client→server envelope (join/mute/leave/signal.* and the SFU RPCs). No-op if the socket
   * isn't open. For plain relays the gateway injects id/ts + huddleId, so the client supplies only
   * type + payload; the SFU RPCs pass an explicit `id` the gateway ECHOES back in its reply, which the
   * `use-sfu-transport` session correlates against to resolve the pending request.
   */
  const send = useCallback((type: HuddleSignalType, payload: unknown, id?: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== ws.OPEN) return;
    ws.send(JSON.stringify(id ? { v: 1, type, id, payload } : { v: 1, type, payload }));
  }, []);

  /** Tear down every browser handle exactly once. Safe to call from unmount, leave, and error paths. */
  const teardown = useCallback(() => {
    liveRef.current = false;
    if (speakingTimerRef.current) {
      clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    // Channel huddles: close the SFU session (producers/consumers/transports/device) BEFORE stopping
    // the local tracks it was publishing. A DM huddle never built one, so this is a no-op there.
    sfuRef.current?.close();
    sfuRef.current = null;
    // Stop the screen capture (M3) BEFORE the mic/cam so its tracks release the surface promptly.
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setScreensharing(false);
    setLocalScreenStream(null);
    setRemoteScreenStreams(new Map());
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setRemoteStreams(new Map());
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
    peerEmailRef.current = null;
    setSpeaking(false);
  }, []);

  /** True once video is confirmed available AND currently enabled — the state peers/tiles read. */
  const videoEnabled = videoAvailable && videoOn;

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
      // Channel huddle: pause/resume the audio PRODUCER too, so the SFU stops forwarding our mic
      // (not just muting the local track). No-op for a DM (no SFU session) — the P2P peer relies on
      // `track.enabled` + the relayed `mute` envelope, both unchanged.
      sfuRef.current?.setAudioPaused(next);
      send('mute', { muted: next });
      // Reflect our own mute on our roster tile immediately (peers get the `mute` relay).
      setParticipants((rows) => rows.map((r) => (r.isSelf ? { ...r, muted: next } : r)));
      return next;
    });
  }, [send]);

  const toggleVideo = useCallback(() => {
    // No-op when the camera never came up (absent/denied) — the audio-only fallback stays put.
    if (!videoAvailableRef.current) return;
    setVideoOn((prev) => {
      const next = !prev;
      // Flip the local video track like mute flips audio — NO renegotiation (§7). Track already added.
      const track = localStreamRef.current?.getVideoTracks()[0];
      if (track) track.enabled = next;
      // Channel huddle: pause/resume the video PRODUCER (mirror of mute). No-op for a DM.
      sfuRef.current?.setVideoPaused(!next);
      send('video', { on: next });
      // Reflect our own video on our roster tile immediately (peers get the `video` relay).
      setParticipants((rows) => rows.map((r) => (r.isSelf ? { ...r, video: next } : r)));
      return next;
    });
  }, [send]);

  /**
   * Stop presenting (M3): restore the DM camera sender / close the SFU screen producer, stop the
   * screen tracks, clear the presenting state, and relay `screenshare{on:false}`. Idempotent — safe to
   * call from the toggle, the track's native `ended` event, and teardown. Reads only refs so it stays
   * a stable callback that never re-creates (and never re-triggers the connect effect).
   */
  const stopScreenshare = useCallback(() => {
    const screen = screenStreamRef.current;
    if (!screen) return;
    screenStreamRef.current = null;
    if (isChannelRef.current) {
      // Channel: close the separate screen producer so `producerClosed` fans out to the room.
      sfuRef.current?.stopScreenShare();
    } else {
      // DM: swap the outgoing video sender back to the camera track (null when audio-only) — the peer
      // then sees the camera again (or an empty video tile), with NO renegotiation.
      const sender = pcRef.current
        ?.getSenders()
        .find((s) => s.track?.kind === 'video' || s.track === null);
      const cameraTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
      void sender?.replaceTrack(cameraTrack).catch(() => {});
    }
    screen.getTracks().forEach((t) => t.stop());
    setLocalScreenStream(null);
    setScreensharing(false);
    setScreenPaused(false);
    screenPausedRef.current = false;
    send('screenshare', { on: false });
    setParticipants((rows) => rows.map((r) => (r.isSelf ? { ...r, screensharing: false } : r)));
  }, [send]);

  /**
   * PAUSE the presentation (multi-presenter etiquette): withhold frames but keep the capture + SFU
   * producer alive, so "Continue" resumes instantly with no re-pick. Channel: the screen track is
   * disabled. DM: the video sender swaps back to the camera. Peers get `screenshare{on:false}` so
   * their stage drops our tile cleanly (no frozen last frame). Fired automatically when ANOTHER
   * participant starts presenting. Stable — refs only.
   */
  const pauseScreenshare = useCallback(() => {
    const screen = screenStreamRef.current;
    if (!screen || screenPausedRef.current) return;
    if (isChannelRef.current) {
      screen.getVideoTracks().forEach((t) => {
        t.enabled = false;
      });
    } else {
      const sender = pcRef.current
        ?.getSenders()
        .find((s) => s.track?.kind === 'video' || s.track === null);
      const cameraTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
      void sender?.replaceTrack(cameraTrack).catch(() => {});
    }
    screenPausedRef.current = true;
    setScreenPaused(true);
    send('screenshare', { on: false });
    setParticipants((rows) => rows.map((r) => (r.isSelf ? { ...r, screensharing: false } : r)));
  }, [send]);

  /** Resume a paused presentation — both shares are then live and viewers can pin either one. */
  const continueScreenshare = useCallback(() => {
    const screen = screenStreamRef.current;
    if (!screen || !screenPausedRef.current) return;
    const screenTrack = screen.getVideoTracks()[0];
    if (!screenTrack) return;
    if (isChannelRef.current) {
      screen.getVideoTracks().forEach((t) => {
        t.enabled = true;
      });
    } else {
      const sender = pcRef.current
        ?.getSenders()
        .find((s) => s.track?.kind === 'video' || s.track === null);
      void sender?.replaceTrack(screenTrack).catch(() => {});
    }
    screenPausedRef.current = false;
    setScreenPaused(false);
    send('screenshare', { on: true });
    setParticipants((rows) => rows.map((r) => (r.isSelf ? { ...r, screensharing: true } : r)));
  }, [send]);

  /**
   * "Present something else": re-open the browser's surface picker and swap the live share to the new
   * choice — mediasoup `replaceTrack` on the screen producer (channel) / the video sender (DM), so
   * peers see the switch with no renegotiation. Also un-pauses (choosing a new surface IS continuing).
   * Dismissing the picker changes nothing.
   */
  const changeScreenshare = useCallback(() => {
    if (!screenStreamRef.current) return;
    void (async () => {
      let next: MediaStream;
      try {
        next = await navigator.mediaDevices.getDisplayMedia(SCREEN_CONSTRAINTS);
      } catch {
        return; // picker dismissed — keep presenting what we were
      }
      const nextTrack = next.getVideoTracks()[0];
      const previous = screenStreamRef.current;
      if (!nextTrack || !liveRef.current || !previous) {
        next.getTracks().forEach((t) => t.stop());
        return;
      }
      nextTrack.addEventListener('ended', () => stopScreenshare());
      if (isChannelRef.current) {
        await sfuRef.current?.replaceTrack('screen', nextTrack);
      } else {
        const sender = pcRef.current
          ?.getSenders()
          .find((s) => s.track?.kind === 'video' || s.track === null);
        void sender?.replaceTrack(nextTrack).catch(() => {});
      }
      previous.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = next;
      setLocalScreenStream(next);
      screenPausedRef.current = false;
      setScreenPaused(false);
      setScreensharing(true);
      send('screenshare', { on: true });
      setParticipants((rows) => rows.map((r) => (r.isSelf ? { ...r, screensharing: true } : r)));
    })();
  }, [send, stopScreenshare]);

  // Auto-pause is fired from the long-lived socket handler; route it through a ref so the handler
  // never needs the callback in its dependency list.
  const pauseScreenshareRef = useRef(pauseScreenshare);
  useEffect(() => {
    pauseScreenshareRef.current = pauseScreenshare;
  }, [pauseScreenshare]);

  const toggleScreenshare = useCallback(() => {
    // Already presenting → stop (mirror of the native "Stop sharing" path).
    if (screenStreamRef.current) {
      stopScreenshare();
      return;
    }
    void (async () => {
      let screen: MediaStream;
      try {
        screen = await navigator.mediaDevices.getDisplayMedia(SCREEN_CONSTRAINTS);
      } catch {
        // User dismissed the picker or the capture failed — stay put, never crash the huddle.
        return;
      }
      const screenTrack = screen.getVideoTracks()[0];
      if (!screenTrack) {
        screen.getTracks().forEach((t) => t.stop());
        return;
      }
      // The picker is modal and may have sat open while the user LEFT the call; if the call is no longer
      // live, stop the just-captured screen and bail — otherwise it keeps capturing with nothing left to
      // stop it (the privacy leak). Checked BEFORE we wire anything up.
      if (!liveRef.current) {
        screen.getTracks().forEach((t) => t.stop());
        return;
      }
      if (isChannelRef.current) {
        // Channel: produce a SEPARATE screen producer (its own presenting tile), distinct from the cam.
        screenStreamRef.current = screen;
        screenTrack.addEventListener('ended', () => stopScreenshare());
        try {
          await sfuRef.current?.startScreenShare(screenTrack);
        } catch {
          screen.getTracks().forEach((t) => t.stop());
          screenStreamRef.current = null;
          return;
        }
      } else {
        // DM: swap the outgoing camera sender's track for the screen track — the peer sees the screen in
        // the existing video tile, with NO renegotiation (§ M3 replaceTrack path). If the DM fell back to
        // audio-only there is NO video sender to swap onto, so we can't actually send the screen — bail
        // rather than flash a misleading "presenting" badge to a peer who'd receive nothing.
        const sender = pcRef.current
          ?.getSenders()
          .find((s) => s.track?.kind === 'video' || s.track === null);
        if (!sender) {
          screen.getTracks().forEach((t) => t.stop());
          return;
        }
        screenStreamRef.current = screen;
        screenTrack.addEventListener('ended', () => stopScreenshare());
        void sender.replaceTrack(screenTrack).catch(() => {});
      }
      setLocalScreenStream(screen);
      setScreensharing(true);
      send('screenshare', { on: true });
      setParticipants((rows) => rows.map((r) => (r.isSelf ? { ...r, screensharing: true } : r)));
    })();
  }, [send, stopScreenshare]);

  /**
   * Watch the local mic RMS and light the speaking ring. A fresh call cleanly restarts the analyser
   * (used after a mic device switch). Stable — reads only refs + the const thresholds. Skipped when Web
   * Audio is unavailable.
   */
  const startSpeakingDetection = useCallback((stream: MediaStream): void => {
    if (speakingTimerRef.current) {
      clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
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
  }, []);

  /**
   * Enumerate mic + camera inputs (labels are only populated by the browser AFTER getUserMedia grants
   * permission) and sync the selected ids to whatever the live tracks actually use. Called once media is
   * up and on every `devicechange`. Best-effort — never throws.
   */
  const refreshDevices = useCallback(async (): Promise<void> => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(devices.filter((d) => d.kind === 'audioinput'));
      setVideoInputs(devices.filter((d) => d.kind === 'videoinput'));
    } catch {
      // enumeration blocked — keep the current lists.
    }
    const stream = localStreamRef.current;
    // `getSettings` is optional-called: some environments / test fakes omit it — never break media setup.
    const micId = stream?.getAudioTracks()[0]?.getSettings?.().deviceId;
    const camId = stream?.getVideoTracks()[0]?.getSettings?.().deviceId;
    if (micId) setSelectedMicId(micId);
    if (camId) setSelectedCamId(camId);
  }, []);

  /**
   * Swap the live microphone to `deviceId`: re-acquire it, preserve the mute intent, replace the track on
   * the P2P sender (DM) or the SFU producer (channel) — no renegotiation — then update the local stream +
   * rebind the speaking analyser. Any failure is a graceful no-op: the current mic keeps producing.
   */
  const selectMic = useCallback(
    async (deviceId: string): Promise<void> => {
      const current = localStreamRef.current;
      if (!current || !deviceId) return;
      let fresh: MediaStream;
      try {
        fresh = await navigator.mediaDevices.getUserMedia({
          audio: { ...AUDIO_ONLY, deviceId: { exact: deviceId } },
        });
      } catch {
        return;
      }
      const track = fresh.getAudioTracks()[0];
      if (!track || !liveRef.current) {
        fresh.getTracks().forEach((t) => t.stop());
        return;
      }
      track.enabled = !mutedRef.current; // preserve mute on the new device
      if (isChannelRef.current) await sfuRef.current?.replaceTrack('mic', track);
      else {
        const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'audio');
        await sender?.replaceTrack(track).catch(() => {});
      }
      const old = current.getAudioTracks()[0];
      if (old) {
        current.removeTrack(old);
        old.stop();
      }
      current.addTrack(track);
      startSpeakingDetection(current); // rebind the analyser to the new mic
      setLocalStream(new MediaStream(current.getTracks())); // force the self-view to re-bind
      setSelectedMicId(deviceId);
    },
    [startSpeakingDetection],
  );

  /** Swap the live camera to `deviceId` — the video mirror of `selectMic`. Preserves the on/off intent. */
  const selectCam = useCallback(async (deviceId: string): Promise<void> => {
    const current = localStreamRef.current;
    if (!current || !deviceId) return;
    let fresh: MediaStream;
    try {
      fresh = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId }, width: 1280, height: 720 },
      });
    } catch {
      return;
    }
    const track = fresh.getVideoTracks()[0];
    if (!track || !liveRef.current) {
      fresh.getTracks().forEach((t) => t.stop());
      return;
    }
    track.enabled = videoOnRef.current; // preserve camera on/off
    if (isChannelRef.current) await sfuRef.current?.replaceTrack('cam', track);
    else {
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      await sender?.replaceTrack(track).catch(() => {});
    }
    const old = current.getVideoTracks()[0];
    if (old) {
      current.removeTrack(old);
      old.stop();
    }
    current.addTrack(track);
    setLocalStream(new MediaStream(current.getTracks())); // re-bind self-view to the new camera
    setSelectedCamId(deviceId);
  }, []);

  // The one connect effect: runs when a ticket arrives, tears everything down when it changes/unmounts.
  useEffect(() => {
    if (!ticket) return;
    let cancelled = false;
    liveRef.current = true;
    setStatus('connecting');

    // Keep the mic/camera pickers fresh as devices are plugged in or removed mid-call.
    const onDeviceChange = () => void refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);

    // The media path is fixed at join by the huddle KIND (§6): a DM keeps the P2P `RTCPeerConnection`;
    // a channel runs through the mediasoup SFU. There is NO mid-call upgrade.
    const isChannel = ticket.kind === 'channel';
    // Mirror the kind into a ref so the stable screenshare toggle picks the SFU vs DM path (M3).
    isChannelRef.current = isChannel;

    /**
     * Attach a freshly-consumed remote SFU track to its peer's `MediaStream` (mic + cam accumulate into
     * ONE stream per peer, so the tile's single `<video>` shows video and the hidden `<audio>` plays
     * audio). Channel-only — the P2P path uses `attachRemoteStream` with a whole browser-built stream.
     */
    const attachRemoteSfuTrack = (
      userEmail: string,
      _kind: HuddleMediaKind,
      source: SfuSource,
      track: MediaStreamTrack,
    ): void => {
      // A remote screen track (M3) accumulates into a SEPARATE per-peer stream so it renders as the
      // large presenting tile, distinct from that peer's camera stream. mic/cam use the shared stream.
      if (source === 'screen') {
        setRemoteScreenStreams((prev) => {
          const next = new Map(prev);
          const stream = next.get(userEmail) ?? new MediaStream();
          for (const t of stream.getVideoTracks()) stream.removeTrack(t);
          stream.addTrack(track);
          next.set(userEmail, stream);
          return next;
        });
        return;
      }
      setRemoteStreams((prev) => {
        const next = new Map(prev);
        const existing = next.get(userEmail);
        const stream = existing ?? new MediaStream();
        // Replace any prior track of the same kind so a re-produce doesn't stack duplicates.
        for (const t of track.kind === 'audio'
          ? stream.getAudioTracks()
          : stream.getVideoTracks()) {
          stream.removeTrack(t);
        }
        stream.addTrack(track);
        next.set(userEmail, stream);
        return next;
      });
      playRemoteAudio(userEmail);
    };

    /**
     * Ensure the peer's audio is audible: bind a hidden autoplay `<audio>` to the peer's accumulating
     * stream. One shared element is fine for 1:1; for a channel every peer's audio track lives in its
     * own stream, so bind the most-recently-updated one (the tiles render video; audio just needs to
     * play). Reads `remoteStreams` via the ref-free setter above, so we look it up on the next tick.
     */
    const playRemoteAudio = (userEmail: string): void => {
      let el = audioElRef.current;
      if (!el) {
        el = document.createElement('audio');
        el.autoplay = true;
        el.setAttribute('data-huddle-remote', 'true');
        document.body.appendChild(el);
        audioElRef.current = el;
      }
      // Defer to a microtask so the just-updated stream is readable; guarded for jsdom/teardown.
      queueMicrotask(() => {
        const stream = remoteStreamsRef.current.get(userEmail);
        if (!stream || !audioElRef.current) return;
        try {
          audioElRef.current.srcObject = stream;
          void audioElRef.current.play?.()?.catch(() => {});
        } catch {
          // best-effort — never break the render on a media error
        }
      });
    };

    /** A remote SFU producer closed: drop that kind's track from the peer's stream (M3: or the screen). */
    const dropRemoteSfuTrack = (
      userEmail: string,
      kind: HuddleMediaKind,
      source: SfuSource,
    ): void => {
      // A closed screen producer (native "Stop sharing" / stop toggle) empties the peer's screen stream
      // so the dock drops the presenting tile. `peer.screenshare{on:false}` clears the badge in parallel.
      if (source === 'screen') {
        setRemoteScreenStreams((prev) => {
          if (!prev.has(userEmail)) return prev;
          const next = new Map(prev);
          next.delete(userEmail);
          return next;
        });
        return;
      }
      setRemoteStreams((prev) => {
        const stream = prev.get(userEmail);
        if (!stream) return prev;
        for (const t of kind === 'audio' ? stream.getAudioTracks() : stream.getVideoTracks()) {
          stream.removeTrack(t);
        }
        return new Map(prev);
      });
    };

    /**
     * Attach the local mic AND camera to the (already-created) peer connection and start speaking
     * detection. Both tracks are added up front so the single offer/answer negotiates audio+video once
     * (§7) — toggling the camera later only flips `track.enabled`, never renegotiates. The video track
     * starts enabled to match the Slack default; the audio-only fallback simply has no video track.
     */
    const attachLocalMedia = (stream: MediaStream, pc: RTCPeerConnection): void => {
      for (const track of stream.getAudioTracks()) pc.addTrack(track, stream);
      for (const track of stream.getVideoTracks()) pc.addTrack(track, stream);
      startSpeakingDetection(stream);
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
      if (stream) attachLocalMedia(stream, pc);
      pcRef.current = pc;
      return pc;
    };

    /**
     * Attach the remote peer's stream. The audio track drives a hidden autoplay `<audio>` (created
     * lazily on first track); the whole stream (audio + video) is also stored in `remoteStreams` keyed
     * by the peer's email so the peer tile can bind its `<video autoplay playsinline>` to it. In 1:1
     * there is exactly one peer, so `peerEmailRef` names it; unknown-peer streams are ignored.
     */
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
      const peer = peerEmailRef.current;
      if (peer) {
        setRemoteStreams((prev) => {
          if (prev.get(peer) === remoteStream) return prev;
          const next = new Map(prev);
          next.set(peer, remoteStream);
          return next;
        });
      }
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

    /**
     * Merge/replace a roster entry immutably; self rows keep the local mute/video state. A peer's
     * initial video is assumed ON (Slack default) until a `peer.video` broadcast says otherwise; self's
     * video reflects whether the camera actually came up. Records the single peer for stream keying.
     */
    const upsertParticipant = (
      email: string,
      isSelf: boolean,
      remoteMuted = false,
      extras?: { name?: string; guest?: boolean },
    ): void => {
      const key = email.trim().toLowerCase();
      // `peerEmailRef` names the SINGLE P2P peer for `ontrack` stream-keying — a DM-only concern. A
      // channel huddle has N peers and keys remote streams by the SFU producer's `userEmail` instead.
      if (!isSelf && !isChannel) peerEmailRef.current = key;
      setParticipants((rows) => {
        if (rows.some((r) => r.email === key)) return rows;
        const video = isSelf ? videoAvailableRef.current : true;
        return [
          ...rows,
          {
            email: key,
            isSelf,
            muted: isSelf ? false : remoteMuted,
            video,
            screensharing: false,
            ...(extras?.name !== undefined ? { name: extras.name } : {}),
            ...(extras?.guest ? { guest: true } : {}),
          },
        ];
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

      // Channel huddle: the SFU session owns the transport/producer/consumer negotiation. Feed it every
      // envelope so it can resolve its correlated RPC replies and react to newProducer/producerClosed.
      // The roster/lifecycle envelopes below still run for BOTH paths (tiles are shared).
      if (isChannel) sfuRef.current?.onSignal(env);

      switch (env.type) {
        case 'welcome': {
          const p = env.payload as WelcomePayload;
          upsertParticipant(myEmailRef.current, true, false, selfExtrasRef.current);
          for (const peer of p.peers) {
            upsertParticipant(peer.userEmail, false, false, {
              name: peer.name,
              guest: peer.guest,
            });
            // P2P only: the deterministic initiator offers. A channel peer publishes to the SFU instead
            // and consumes each `newProducer`, so there is no per-peer offer.
            if (!isChannel) void maybeOffer(peer.userEmail);
          }
          break;
        }
        case 'peer.joined': {
          const p = env.payload as PeerJoinedPayload;
          upsertParticipant(p.userEmail, false, false, { name: p.name, guest: p.guest });
          if (!isChannel) void maybeOffer(p.userEmail);
          break;
        }
        case 'peer.left': {
          const p = env.payload as PeerLeftPayload;
          const key = p.userEmail.trim().toLowerCase();
          setParticipants((rows) => rows.filter((r) => r.email !== key));
          if (peerEmailRef.current === key) peerEmailRef.current = null;
          setRemoteStreams((prev) => {
            if (!prev.has(key)) return prev;
            const next = new Map(prev);
            next.delete(key);
            return next;
          });
          // Drop any presenting tile that peer was showing (M3).
          setRemoteScreenStreams((prev) => {
            if (!prev.has(key)) return prev;
            const next = new Map(prev);
            next.delete(key);
            return next;
          });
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
        case 'peer.video': {
          const p = env.payload as PeerVideoPayload;
          const key = p.userEmail.trim().toLowerCase();
          setParticipants((rows) =>
            rows.map((r) => (r.email === key && !r.isSelf ? { ...r, video: p.on } : r)),
          );
          break;
        }
        case 'peer.screenshare': {
          const p = env.payload as PeerScreensharePayload;
          const key = p.userEmail.trim().toLowerCase();
          setParticipants((rows) =>
            rows.map((r) => (r.email === key && !r.isSelf ? { ...r, screensharing: p.on } : r)),
          );
          // Another participant started presenting while WE are actively presenting → auto-PAUSE our
          // share (multi-presenter etiquette) instead of the two silently fighting for the stage. The
          // controls then offer Stop / Continue (both live, pinnable) / Present something else.
          if (
            p.on &&
            key !== myEmailRef.current.trim().toLowerCase() &&
            screenStreamRef.current &&
            !screenPausedRef.current
          ) {
            pauseScreenshareRef.current();
          }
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

    /**
     * Grab the mic + camera, then open the socket and announce `join`. Ordering: media first so the
     * offer can add both tracks synchronously once a peer arrives. Video is requested up front; if the
     * camera is absent/denied we retry audio-only and mark video unavailable (§7) rather than crash —
     * only a mic failure fails the whole huddle.
     */
    const start = async (): Promise<void> => {
      let stream: MediaStream;
      let hasVideo = true;
      try {
        stream = await navigator.mediaDevices.getUserMedia(AV_CONSTRAINTS);
      } catch {
        // Camera absent/denied (or a device error): fall back to audio-only so the huddle survives.
        try {
          stream = await navigator.mediaDevices.getUserMedia(AUDIO_CONSTRAINTS);
          hasVideo = false;
        } catch {
          if (!cancelled) setStatus('failed');
          return;
        }
      }
      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      localStreamRef.current = stream;
      setLocalStream(stream);
      if (!hasVideo) {
        setVideoAvailable(false);
        setVideoOn(false);
      }
      // Now that permission is granted, enumerate devices with labels for the mic/camera pickers.
      void refreshDevices();
      // Channel huddle: build the SFU session now (inert until `start`), wiring its remote-track and
      // producer-closed callbacks onto the SAME `remoteStreams`/`participants` state the tiles render.
      // A DM never constructs one — the P2P `RTCPeerConnection` path below is completely unchanged.
      if (isChannel) {
        sfuRef.current = createSfuSession(
          {
            send,
            onRemoteTrack: attachRemoteSfuTrack,
            onProducerClosed: dropRemoteSfuTrack,
            onError: () => {
              if (!cancelled) setStatus('failed');
            },
          },
          // Pass the ticket's STUN+TURN so the SFU transport can relay through coturn when direct UDP to
          // the media server is blocked — without this, channel huddles fail on restrictive networks.
          ticket.iceServers,
        );
      }

      const ws = new WebSocket(`${ticket.wsUrl}?token=${encodeURIComponent(ticket.token)}`);
      wsRef.current = ws;
      ws.onopen = () => {
        // The gateway trusts the persisted huddle kind, but sending it keeps the wire self-describing.
        send('join', { kind: ticket.kind });
        // When we fell back to audio-only, announce camera-off up front (ordered after `join` on the
        // one socket) so peers render our avatar, not a permanent blank <video> box for a track we
        // never sent. Without this the remote tile assumes video:true and binds a track-less stream.
        if (!hasVideo) send('video', { on: false });
        // Channel huddle: once the socket is open, load the Device + transports and start publishing.
        // On success the huddle is live (no P2P `connectionstatechange` to flip `status` for the SFU).
        if (isChannel && sfuRef.current) {
          void sfuRef.current.start(stream).then(() => {
            if (!cancelled) setStatus((s) => (s === 'connecting' ? 'connected' : s));
          });
          // Speaking detection rides the local mic for the SFU path too (the P2P path starts it when
          // it attaches local media to the peer connection, which never happens for a channel).
          startSpeakingDetection(stream);
        }
      };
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
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
      teardown();
    };
    // Keyed on the ticket (a new ticket is a new call) plus the stable callbacks. Status is read via
    // functional updaters, never captured, so this effect never re-negotiates on a re-render.
  }, [ticket, send, teardown, refreshDevices, startSpeakingDetection]);

  return {
    status,
    participants,
    muted,
    videoOn: videoEnabled,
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
  };
}
