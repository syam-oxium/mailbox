'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@email-platform/ui';
import { CalendarClock, Camera, FileAudio, FileText, ImageIcon, Mic } from 'lucide-react';

/**
 * WhatsApp-style attach menu (§ chat-attachments-whatsapp-plan Feature A). A small popover grid of tinted
 * entries opened from the composer's paperclip. Pure presentation: every entry calls back to the composer,
 * which owns the hidden file inputs, the recorder, and the event modal. Dismisses on Escape / outside click
 * (mirrors the emoji-picker). Camera falls back to the file picker on desktop (the `capture` hint only
 * changes behaviour on mobile). Voice note is hidden when `MediaRecorder`/mic capture is unavailable (A7).
 */

export interface AttachMenuProps {
  /** Open a hidden `<input type=file>` with the given `accept` (+ optional multiple / camera capture). */
  onPickFiles: (accept: string, opts?: { multiple?: boolean; capture?: boolean }) => void;
  onRecordVoice: () => void;
  /** Open the event compose modal (S9) — the composer owns the modal state. */
  onComposeEvent: () => void;
  onClose: () => void;
  /** Whether the browser can record a voice note (feature-detected by the composer). */
  voiceAvailable: boolean;
}

const DOC_ACCEPT =
  'application/pdf,text/plain,text/csv,application/zip,application/msword,' +
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document,' +
  'application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,' +
  'application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation';

interface Entry {
  key: string;
  label: string;
  icon: typeof FileText;
  tint: string;
  onClick: () => void;
}

export function AttachMenu({
  onPickFiles,
  onRecordVoice,
  onComposeEvent,
  onClose,
  voiceAvailable,
}: AttachMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    // Defer so the click that opened the menu doesn't immediately close it.
    const t = setTimeout(() => document.addEventListener('mousedown', onDown), 0);
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
    };
  }, [onClose]);

  const pick = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const entries: Entry[] = [
    {
      key: 'document',
      label: 'Document',
      icon: FileText,
      tint: 'bg-violet-500/15 text-violet-600',
      onClick: pick(() => onPickFiles(DOC_ACCEPT, { multiple: true })),
    },
    {
      key: 'photos',
      label: 'Photos',
      icon: ImageIcon,
      tint: 'bg-sky-500/15 text-sky-600',
      onClick: pick(() =>
        onPickFiles('image/png,image/jpeg,image/gif,image/webp', { multiple: true }),
      ),
    },
    {
      key: 'camera',
      label: 'Camera',
      icon: Camera,
      tint: 'bg-rose-500/15 text-rose-600',
      onClick: pick(() => onPickFiles('image/*', { capture: true })),
    },
    {
      key: 'audio',
      label: 'Audio',
      icon: FileAudio,
      tint: 'bg-amber-500/15 text-amber-600',
      onClick: pick(() => onPickFiles('audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/webm')),
    },
    {
      key: 'event',
      label: 'Event',
      icon: CalendarClock,
      tint: 'bg-teal-500/15 text-teal-600',
      onClick: pick(onComposeEvent),
    },
    ...(voiceAvailable
      ? [
          {
            key: 'voice',
            label: 'Voice note',
            icon: Mic,
            tint: 'bg-emerald-500/15 text-emerald-600',
            onClick: pick(onRecordVoice),
          } as Entry,
        ]
      : []),
  ];

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Attach"
      className="absolute bottom-full left-0 z-30 mb-2 grid w-64 grid-cols-3 gap-1 rounded-2xl border border-border bg-popover p-2 shadow-lg"
    >
      {entries.map((e) => {
        const Icon = e.icon;
        return (
          <button
            key={e.key}
            type="button"
            role="menuitem"
            onClick={e.onClick}
            className="flex flex-col items-center gap-1.5 rounded-xl p-2 text-center transition-colors hover:bg-accent"
          >
            <span className={cn('flex size-10 items-center justify-center rounded-full', e.tint)}>
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <span className="text-[11px] text-muted-foreground">{e.label}</span>
          </button>
        );
      })}
    </div>
  );
}
