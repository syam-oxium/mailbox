'use client';

import { cn } from '@email-platform/ui';

export interface WaveformProps {
  /** Peak samples in 0..1. A short array (~40–64) renders as vertical bars. */
  samples: number[];
  /** 0..1 playback progress; bars before it render in the accent colour. Omit for a static bar. */
  progress?: number;
  className?: string;
  /** Click/seek handler — receives the 0..1 position clicked. Omit for a non-interactive bar. */
  onSeek?: (position: number) => void;
}

/**
 * A tiny dependency-free waveform bar (§ chat-attachments-whatsapp-plan Feature B). Renders `samples` as
 * evenly-spaced vertical bars in an SVG; the portion before `progress` is tinted with the primary colour
 * so it doubles as a scrubber for the voice player. No `wavesurfer.js` — a ~40-line SVG suffices.
 */
export function Waveform({ samples, progress, className, onSeek }: WaveformProps) {
  const bars = samples.length > 0 ? samples : Array(24).fill(0.15);
  const gap = 1;
  const barWidth = 2;
  const width = bars.length * (barWidth + gap);
  const height = 24;
  const playedIndex = progress != null ? Math.round(progress * bars.length) : -1;

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
    onSeek(Math.min(1, Math.max(0, pos)));
  };

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn('h-6 w-full', onSeek && 'cursor-pointer', className)}
      onClick={handleClick}
      role={onSeek ? 'slider' : 'img'}
      aria-label="Audio waveform"
    >
      {bars.map((s, i) => {
        const h = Math.max(2, Math.min(1, s) * height);
        const x = i * (barWidth + gap);
        const y = (height - h) / 2;
        const played = i < playedIndex;
        return (
          <rect
            key={i}
            x={x}
            y={y}
            width={barWidth}
            height={h}
            rx={1}
            className={played ? 'fill-primary' : 'fill-muted-foreground/40'}
          />
        );
      })}
    </svg>
  );
}
