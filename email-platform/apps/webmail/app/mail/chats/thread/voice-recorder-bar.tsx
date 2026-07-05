'use client';

import { useEffect } from 'react';
import { Button, cn } from '@email-platform/ui';
import { ArrowUp, Trash2 } from 'lucide-react';
import { useVoiceRecorder, type RecordedVoice } from './use-voice-recorder';
import { Waveform } from './waveform';
import { formatDuration } from './attachment-format';

/**
 * The in-composer voice recording strip (§ chat-attachments-whatsapp-plan Feature B). Replaces the
 * textarea row while recording: a pulsing red dot, a live waveform, the elapsed timer, a cancel (trash)
 * and a send control. Recording starts on mount — the attach-menu click that opened it is the user
 * gesture that authorizes the mic. Send stops + finalizes and hands the blob to `onComplete` (the composer
 * uploads + auto-sends it); cancel/too-short discards and closes.
 */

export interface VoiceRecorderBarProps {
  onCancel: () => void;
  onComplete: (voice: RecordedVoice) => void;
}

export function VoiceRecorderBar({ onCancel, onComplete }: VoiceRecorderBarProps) {
  const { status, elapsedMs, liveWaveform, error, start, cancel, stop } = useVoiceRecorder();

  // `start` is a stable useCallback, so this effectively runs once — recording begins on mount (the
  // attach-menu click that opened this bar is the user gesture that authorizes the microphone).
  useEffect(() => {
    void start();
  }, [start]);

  const handleSend = async () => {
    const voice = await stop();
    if (voice) onComplete(voice);
    else onCancel(); // too short / empty — just close
  };

  const handleCancel = () => {
    cancel();
    onCancel();
  };

  if (error) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 px-4 py-3">
        <span className="text-sm text-destructive">{error}</span>
        <Button type="button" size="sm" variant="ghost" onClick={handleCancel}>
          Close
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
      <span
        className={cn(
          'size-2.5 shrink-0 rounded-full bg-red-500',
          status === 'recording' && 'animate-pulse',
        )}
        aria-hidden="true"
      />
      <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
        {formatDuration(elapsedMs)}
      </span>
      <div className="min-w-0 flex-1">
        <Waveform samples={liveWaveform} />
      </div>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Cancel recording"
        className="size-8 shrink-0 rounded-full text-muted-foreground"
        onClick={handleCancel}
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        size="icon"
        aria-label="Send voice note"
        className="size-8 shrink-0 rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
        onClick={() => void handleSend()}
      >
        <ArrowUp className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
