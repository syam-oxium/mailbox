'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * Live media the recorder composites. Passed from the dock (which already assembles these for the
 * tiles), so the recorder never touches the socket/peer engine — it only reads streams. Screen shares
 * become the hero; camera streams become the grid/filmstrip; every audio track is mixed into one track.
 */
export interface HuddleRecorderSources {
  localStream: MediaStream | null;
  remoteStreams: Map<string, MediaStream>;
  localScreenStream: MediaStream | null;
  remoteScreenStreams: Map<string, MediaStream>;
}

export interface UseHuddleRecorderResult {
  /** True while a recording is in progress. */
  isRecording: boolean;
  /** Whole seconds elapsed in the current recording (0 when idle) — for the on-screen REC timer. */
  elapsedSec: number;
  /** False when the browser can't record (no MediaRecorder / no canvas.captureStream / no webm). */
  supported: boolean;
  /** A user-facing error if a recording failed to start; cleared on the next start. */
  error: string | null;
  /** Start (if idle) or stop + download (if recording). */
  toggle: () => void;
}

// The recording canvas is a fixed 720p 16:9 stage — a good size/quality trade-off for a .webm the
// user downloads. Everything is letterboxed/gridded into this frame.
const CANVAS_W = 1280;
const CANVAS_H = 720;
const FPS = 30;

/** Pick the best webm mime the browser can actually record, or '' if it can't record webm at all. */
export function pickRecordingMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c)) return c;
    } catch {
      // isTypeSupported can throw on some engines for exotic strings — treat as unsupported.
    }
  }
  return '';
}

/** Column count for an N-up camera grid drawn onto the recording canvas. */
export function recordGridCols(n: number): number {
  if (n <= 1) return 1;
  if (n <= 4) return 2;
  if (n <= 9) return 3;
  return 4;
}

/** mm:ss for the on-screen REC timer and the download filename. */
export function formatElapsed(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = Math.floor(s / 60)
    .toString()
    .padStart(2, '0');
  const ss = (s % 60).toString().padStart(2, '0');
  return `${mm}:${ss}`;
}

/** A local timestamp for the download filename, e.g. `20260709-143001`. */
function recordingStamp(): string {
  const d = new Date();
  const p = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

type VideoSource = { stream: MediaStream; isScreen: boolean };

/** Screen shares first (they become the hero), then any camera stream with a live video track. */
function gatherVideoSources(s: HuddleRecorderSources): VideoSource[] {
  const screens: MediaStream[] = [];
  if (s.localScreenStream) screens.push(s.localScreenStream);
  for (const st of s.remoteScreenStreams.values()) screens.push(st);

  const cams: MediaStream[] = [];
  const hasLiveVideo = (st: MediaStream) =>
    st.getVideoTracks().some((t) => t.readyState === 'live');
  if (s.localStream && hasLiveVideo(s.localStream)) cams.push(s.localStream);
  for (const st of s.remoteStreams.values()) if (hasLiveVideo(st)) cams.push(st);

  return [
    ...screens.map((stream) => ({ stream, isScreen: true })),
    ...cams.map((stream) => ({ stream, isScreen: false })),
  ];
}

/** Every stream that carries audio (mic + remotes + any shared-screen/system audio). */
function gatherAudioStreams(s: HuddleRecorderSources): MediaStream[] {
  const out: MediaStream[] = [];
  const push = (st: MediaStream | null) => {
    if (st && st.getAudioTracks().length > 0) out.push(st);
  };
  push(s.localStream);
  for (const st of s.remoteStreams.values()) push(st);
  push(s.localScreenStream);
  for (const st of s.remoteScreenStreams.values()) push(st);
  return out;
}

/** Draw `video` into the box, preserving aspect ratio — `cover` crops to fill, else letterboxes. */
function drawFitted(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  x: number,
  y: number,
  w: number,
  h: number,
  mode: 'cover' | 'contain',
): void {
  const vw = video.videoWidth || 16;
  const vh = video.videoHeight || 9;
  const scale = mode === 'cover' ? Math.max(w / vw, h / vh) : Math.min(w / vw, h / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  ctx.drawImage(video, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

interface RecordingRig {
  recorder: MediaRecorder;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  container: HTMLDivElement;
  videos: Map<MediaStream, HTMLVideoElement>;
  audioCtx: AudioContext | null;
  raf: number;
  chunks: Blob[];
  mime: string;
}

/**
 * Client-side huddle recording. Composites the live screen-share + camera streams onto an offscreen
 * canvas and mixes every audio track into one track (Web Audio), then records the pair with
 * `MediaRecorder` and downloads a `.webm` on stop. No server involvement — it records exactly what the
 * dock already has. Screen-shares that start mid-recording appear (video sources are re-synced every
 * frame); audio is snapshotted at start, so a peer who joins mid-recording is captured on video but not
 * audio. Every step is guarded so a recorder failure never disturbs the call.
 */
export function useHuddleRecorder(sources: HuddleRecorderSources): UseHuddleRecorderResult {
  const supported = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
      pickRecordingMime() !== '',
    [],
  );

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Freshest sources for the draw loop, without restarting the recorder when they change.
  const sourcesRef = useRef(sources);
  useEffect(() => {
    sourcesRef.current = sources;
  }, [sources]);

  const rigRef = useRef<RecordingRig | null>(null);

  const cleanupRig = useCallback(() => {
    const rig = rigRef.current;
    if (!rig) return;
    rigRef.current = null;
    try {
      cancelAnimationFrame(rig.raf);
    } catch {
      /* noop */
    }
    for (const el of rig.videos.values()) {
      try {
        el.pause();
        el.srcObject = null;
      } catch {
        /* noop */
      }
    }
    rig.videos.clear();
    try {
      rig.container.remove();
    } catch {
      /* noop */
    }
    if (rig.audioCtx) {
      try {
        void rig.audioCtx.close();
      } catch {
        /* noop */
      }
    }
  }, []);

  const downloadRecording = useCallback((chunks: Blob[], mime: string) => {
    try {
      if (chunks.length === 0) return;
      const blob = new Blob(chunks, { type: mime || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `huddle-${recordingStamp()}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Give the browser a moment to start the download before releasing the blob.
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      /* download is best-effort */
    }
  }, []);

  // Keep exactly one hidden <video> per current source stream, playing muted, so the draw loop can
  // sample them. Added/removed as screen-shares and cameras come and go mid-recording.
  const syncVideos = useCallback((rig: RecordingRig, wanted: VideoSource[]) => {
    const wantedStreams = new Set(wanted.map((v) => v.stream));
    for (const [stream, el] of rig.videos) {
      if (!wantedStreams.has(stream)) {
        try {
          el.pause();
          el.srcObject = null;
          el.remove();
        } catch {
          /* noop */
        }
        rig.videos.delete(stream);
      }
    }
    for (const { stream } of wanted) {
      if (rig.videos.has(stream)) continue;
      const el = document.createElement('video');
      el.muted = true;
      el.playsInline = true;
      el.autoplay = true;
      try {
        el.srcObject = stream;
        rig.container.appendChild(el);
        void el.play?.().catch(() => {});
      } catch {
        /* noop */
      }
      rig.videos.set(stream, el);
    }
  }, []);

  const drawFrame = useCallback(
    (rig: RecordingRig) => {
      const { ctx } = rig;
      const sources = gatherVideoSources(sourcesRef.current);
      syncVideos(rig, sources);

      ctx.fillStyle = '#18181b'; // zinc-900 — matches the on-screen stage
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      const ready = (v: VideoSource) => {
        const el = rig.videos.get(v.stream);
        return el && el.readyState >= 2 ? el : null;
      };
      const screen = sources.find((v) => v.isScreen) ?? null;
      const cams = sources.filter((v) => !v.isScreen);

      if (screen) {
        // Hero screen-share fills the frame (contain), with cameras as a thumbnail row along the bottom.
        const el = ready(screen);
        if (el) drawFitted(ctx, el, 0, 0, CANVAS_W, CANVAS_H, 'contain');
        const strip = cams.slice(0, 6);
        if (strip.length > 0) {
          const tw = 200;
          const th = 112;
          const gap = 12;
          const totalW = strip.length * tw + (strip.length - 1) * gap;
          let x = (CANVAS_W - totalW) / 2;
          const y = CANVAS_H - th - 16;
          for (const cam of strip) {
            const cel = ready(cam);
            ctx.fillStyle = 'rgba(0,0,0,0.5)';
            ctx.fillRect(x, y, tw, th);
            if (cel) drawFitted(ctx, cel, x, y, tw, th, 'cover');
            x += tw + gap;
          }
        }
      } else if (cams.length > 0) {
        // Camera grid fills the frame.
        const cols = recordGridCols(cams.length);
        const rows = Math.ceil(cams.length / cols);
        const gap = 10;
        const cellW = (CANVAS_W - gap * (cols + 1)) / cols;
        const cellH = (CANVAS_H - gap * (rows + 1)) / rows;
        cams.forEach((cam, i) => {
          const r = Math.floor(i / cols);
          const c = i % cols;
          const x = gap + c * (cellW + gap);
          const y = gap + r * (cellH + gap);
          const cel = ready(cam);
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          ctx.fillRect(x, y, cellW, cellH);
          if (cel) drawFitted(ctx, cel, x, y, cellW, cellH, 'cover');
        });
      } else {
        // Audio-only: a label so the frame isn't blank.
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = '28px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Audio recording', CANVAS_W / 2, CANVAS_H / 2);
      }

      rig.raf = requestAnimationFrame(() => drawFrame(rig));
    },
    [syncVideos],
  );

  const start = useCallback(() => {
    if (!supported || rigRef.current) return;
    setError(null);
    const snapshot = sourcesRef.current;
    let container: HTMLDivElement | null = null;
    let audioCtx: AudioContext | null = null;
    try {
      const mime = pickRecordingMime();

      const canvas = document.createElement('canvas');
      canvas.width = CANVAS_W;
      canvas.height = CANVAS_H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no-2d-context');

      container = document.createElement('div');
      container.setAttribute('aria-hidden', 'true');
      container.style.cssText =
        'position:fixed;left:-99999px;top:0;width:1px;height:1px;overflow:hidden;pointer-events:none;';
      document.body.appendChild(container);

      // Mix every audio track into one track (snapshotted at start).
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      let mixedAudio: MediaStreamTrack | null = null;
      if (AudioCtor) {
        try {
          audioCtx = new AudioCtor();
          const dest = audioCtx.createMediaStreamDestination();
          for (const st of gatherAudioStreams(snapshot)) {
            try {
              audioCtx.createMediaStreamSource(st).connect(dest);
            } catch {
              /* a track already bound to another graph — skip it */
            }
          }
          mixedAudio = dest.stream.getAudioTracks()[0] ?? null;
        } catch {
          audioCtx = null;
        }
      }

      const canvasStream = canvas.captureStream(FPS);
      if (mixedAudio) canvasStream.addTrack(mixedAudio);

      const recorder = new MediaRecorder(canvasStream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e: BlobEvent) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        downloadRecording(chunks, mime);
        cleanupRig();
      };

      const rig: RecordingRig = {
        recorder,
        canvas,
        ctx,
        container,
        videos: new Map(),
        audioCtx,
        raf: 0,
        chunks,
        mime,
      };
      rigRef.current = rig;
      recorder.start(1000);
      drawFrame(rig);
      setIsRecording(true);
    } catch {
      setError('Recording could not start on this device.');
      try {
        container?.remove();
      } catch {
        /* noop */
      }
      if (audioCtx) {
        try {
          void audioCtx.close();
        } catch {
          /* noop */
        }
      }
      rigRef.current = null;
      setIsRecording(false);
    }
  }, [supported, drawFrame, downloadRecording, cleanupRig]);

  const stop = useCallback(() => {
    const rig = rigRef.current;
    setIsRecording(false);
    if (!rig) return;
    try {
      if (rig.recorder.state !== 'inactive') rig.recorder.stop();
      else cleanupRig();
    } catch {
      cleanupRig();
    }
  }, [cleanupRig]);

  const toggle = useCallback(() => {
    if (rigRef.current) stop();
    else start();
  }, [start, stop]);

  // Tick the elapsed timer once per second while recording.
  useEffect(() => {
    if (!isRecording) {
      setElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Stop + clean up if the dock unmounts mid-recording (e.g. the user leaves the huddle).
  useEffect(
    () => () => {
      const rig = rigRef.current;
      if (rig) {
        try {
          if (rig.recorder.state !== 'inactive') rig.recorder.stop();
        } catch {
          /* noop */
        }
        cleanupRig();
      }
    },
    [cleanupRig],
  );

  return { isRecording, elapsedSec, supported, error, toggle };
}
