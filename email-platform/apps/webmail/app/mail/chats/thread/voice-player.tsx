'use client';

import { useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { AttachmentVM } from './types';
import { Waveform } from './waveform';
import { formatBytes, formatDuration } from './attachment-format';

/**
 * Inline audio / voice-note player (§ chat-attachments-whatsapp-plan Feature B, C2). A compact bubble: a
 * play/pause button, the static waveform (from `attachment.waveform` for a voice note, a flat bar for a
 * plain audio file, which doubles as a click-to-seek scrubber), and the duration. Backed by ONE hidden
 * `<audio>` whose src is the `canSee`-gated serve URL. All audio APIs are touched only in handlers — no
 * SSR access. A full audio FILE also shows its filename + size as a caption; a voice note stays a bubble.
 */
export function VoicePlayer({ attachment }: { attachment: AttachmentVM }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const isVoice = attachment.kind === 'voice';

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) void el.play()?.catch(() => {});
    else el.pause();
  };

  const seek = (pos: number) => {
    const el = audioRef.current;
    if (!el || !Number.isFinite(el.duration)) return;
    el.currentTime = pos * el.duration;
    setProgress(pos);
  };

  const onTime = () => {
    const el = audioRef.current;
    if (!el || !Number.isFinite(el.duration) || el.duration === 0) return;
    setProgress(el.currentTime / el.duration);
  };

  return (
    <div className="max-w-sm">
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-background/60 px-3 py-2">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Pause' : 'Play'}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4 translate-x-px" />}
        </button>
        <div className="min-w-0 flex-1">
          <Waveform samples={attachment.waveform ?? []} progress={progress} onSeek={seek} />
        </div>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {formatDuration(attachment.durationMs)}
        </span>
        <audio
          ref={audioRef}
          src={attachment.url}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setProgress(0);
          }}
          onTimeUpdate={onTime}
          className="hidden"
        />
      </div>
      {!isVoice && (
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {attachment.filename} · {formatBytes(attachment.size)}
        </p>
      )}
    </div>
  );
}
