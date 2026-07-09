'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, cn } from '@email-platform/ui';
import {
  Circle,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  MonitorPause,
  MonitorUp,
  PhoneOff,
  Play,
  Settings,
  Square,
  Video,
  VideoOff,
} from 'lucide-react';

export interface HuddleControlsProps {
  muted: boolean;
  onToggleMute: () => void;
  /** True when the local camera is on (Slack default). Undefined keeps the M0 audio-only layout. */
  videoOn?: boolean;
  /** False when no camera was available — the toggle renders disabled. */
  videoAvailable?: boolean;
  /** Flip the local camera on/off ("audio-only mode" = off). Omitted keeps the button out of the row. */
  onToggleVideo?: () => void;
  /** True while THIS user is presenting their screen (M3). */
  screensharing?: boolean;
  /** Start/stop presenting the screen (M3). Omitted keeps the Monitor button out of the row. */
  onToggleScreenshare?: () => void;
  /** True while our presentation is PAUSED (auto-paused because someone else started presenting). */
  screenPaused?: boolean;
  /** The paused menu's "Stop presentation". */
  onStopPresentation?: () => void;
  /** The paused menu's "Continue presentation" — both shares go live; viewers can pin either. */
  onContinuePresentation?: () => void;
  /** The paused menu's "Present something else" — re-opens the browser's surface picker. */
  onPresentSomethingElse?: () => void;
  /** Available microphone inputs for the source picker; when provided (with `onSelectMic`) the gear shows. */
  audioInputs?: MediaDeviceInfo[];
  /** Available camera inputs for the source picker. */
  videoInputs?: MediaDeviceInfo[];
  selectedMicId?: string;
  selectedCamId?: string;
  onSelectMic?: (deviceId: string) => void;
  onSelectCam?: (deviceId: string) => void;
  /** True while a local recording is in progress (turns the Record button into a Stop button). */
  recording?: boolean;
  /** Start/stop recording the huddle. Omitted (or when unsupported) keeps the Record button hidden. */
  onToggleRecording?: () => void;
  /** A short label shown on the Record button while recording (e.g. the mm:ss elapsed timer). */
  recordingLabel?: string;
  onLeave: () => void;
}

/** A device picker (mic + camera source) behind a gear button. Native `<select>`s — accessible + reliable.
 * Dismisses on Escape / outside click (like the attach + emoji menus). */
function DeviceMenu({
  audioInputs = [],
  videoInputs = [],
  selectedMicId = '',
  selectedCamId = '',
  onSelectMic,
  onSelectCam,
}: Pick<
  HuddleControlsProps,
  'audioInputs' | 'videoInputs' | 'selectedMicId' | 'selectedCamId' | 'onSelectMic' | 'onSelectCam'
>) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const label = (d: MediaDeviceInfo, i: number, kind: string) => d.label || `${kind} ${i + 1}`;

  return (
    <div className="relative" ref={ref}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label="Microphone & camera settings"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="gap-1.5"
      >
        <Settings className="size-4" aria-hidden="true" />
      </Button>
      {open && (
        <div className="absolute bottom-full right-0 z-30 mb-2 w-64 space-y-3 rounded-2xl border border-border bg-popover p-3 text-left shadow-lg">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Microphone</span>
            <select
              value={selectedMicId}
              onChange={(e) => onSelectMic?.(e.target.value)}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
            >
              {audioInputs.length === 0 && <option value="">System default</option>}
              {audioInputs.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {label(d, i, 'Microphone')}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Camera</span>
            <select
              value={selectedCamId}
              onChange={(e) => onSelectCam?.(e.target.value)}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
            >
              {videoInputs.length === 0 && <option value="">System default</option>}
              {videoInputs.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {label(d, i, 'Camera')}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}

/**
 * The paused-presentation button + menu: shown INSTEAD of "Stop sharing" while our share is paused
 * (another participant took the stage). Clicking opens a small overlay proximate to the button with
 * the three moves: Continue presentation (both live, pinnable), Present something else (re-pick the
 * surface), Stop presentation. Same dismiss pattern as the device menu (Escape / outside click).
 */
function PausedPresentationMenu({
  onStop,
  onContinue,
  onChange,
}: {
  onStop?: () => void;
  onContinue?: () => void;
  onChange?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const item = (
    label: string,
    Icon: typeof Play,
    action: (() => void) | undefined,
    destructive = false,
  ) => (
    <button
      type="button"
      onClick={() => {
        setOpen(false);
        action?.();
      }}
      className={cn(
        'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        destructive && 'text-destructive hover:bg-destructive/10',
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {label}
    </button>
  );

  return (
    <div className="relative" ref={ref}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={open}
        aria-label="Presentation paused — options"
        onClick={() => setOpen((o) => !o)}
        className="gap-1.5 border-warning/60 text-warning"
      >
        <MonitorPause className="size-4" aria-hidden="true" />
        Presentation paused
      </Button>
      {open && (
        <div className="absolute bottom-full right-0 z-40 mb-2 w-56 space-y-0.5 rounded-2xl border border-border bg-popover p-1.5 shadow-lg">
          {item('Continue presentation', Play, onContinue)}
          {item('Present something else', MonitorUp, onChange)}
          {item('Stop presentation', MonitorOff, onStop, true)}
        </div>
      )}
    </div>
  );
}

/**
 * The huddle dock's action row (huddle plan §5.4, §7): mute, a camera on/off toggle (M2), screen-share,
 * a device-source picker (mic + camera), and leave. The camera toggle only renders when `onToggleVideo`
 * is provided, so the M0 audio-only dock is unchanged. Presentation only — the media/socket effects live
 * in `use-huddle`. Uses `@email-platform/ui` `Button`, not raw radix, so it inherits our beige/serif tokens.
 */
export function HuddleControls({
  muted,
  onToggleMute,
  videoOn = false,
  videoAvailable = true,
  onToggleVideo,
  screensharing = false,
  onToggleScreenshare,
  screenPaused = false,
  onStopPresentation,
  onContinuePresentation,
  onPresentSomethingElse,
  audioInputs,
  videoInputs,
  selectedMicId,
  selectedCamId,
  onSelectMic,
  onSelectCam,
  recording = false,
  onToggleRecording,
  recordingLabel,
  onLeave,
}: HuddleControlsProps) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={muted}
        aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
        onClick={onToggleMute}
        className={cn('gap-1.5', muted && 'border-destructive/40 text-destructive')}
      >
        {muted ? (
          <MicOff className="size-4" aria-hidden="true" />
        ) : (
          <Mic className="size-4" aria-hidden="true" />
        )}
        {muted ? 'Unmute' : 'Mute'}
      </Button>
      {onToggleVideo && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!videoAvailable}
          aria-pressed={videoOn}
          aria-label={videoOn ? 'Turn camera off' : 'Turn camera on'}
          onClick={onToggleVideo}
          className={cn('gap-1.5', !videoOn && 'border-destructive/40 text-destructive')}
        >
          {videoOn ? (
            <Video className="size-4" aria-hidden="true" />
          ) : (
            <VideoOff className="size-4" aria-hidden="true" />
          )}
          {videoOn ? 'Stop video' : 'Start video'}
        </Button>
      )}
      {onToggleScreenshare &&
        (screenPaused ? (
          <PausedPresentationMenu
            onStop={onStopPresentation}
            onContinue={onContinuePresentation}
            onChange={onPresentSomethingElse}
          />
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={screensharing}
            aria-label={screensharing ? 'Stop sharing your screen' : 'Share your screen'}
            onClick={onToggleScreenshare}
            className={cn('gap-1.5', screensharing && 'border-primary/50 text-primary')}
          >
            {screensharing ? (
              <MonitorOff className="size-4" aria-hidden="true" />
            ) : (
              <Monitor className="size-4" aria-hidden="true" />
            )}
            {screensharing ? 'Stop sharing' : 'Share screen'}
          </Button>
        ))}
      {onToggleRecording && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={recording}
          aria-label={recording ? 'Stop recording' : 'Record huddle'}
          onClick={onToggleRecording}
          className={cn('gap-1.5', recording && 'border-destructive/50 text-destructive')}
        >
          {recording ? (
            <Square className="size-4 fill-current" aria-hidden="true" />
          ) : (
            <Circle className="size-4 fill-destructive text-destructive" aria-hidden="true" />
          )}
          {recording ? (recordingLabel ?? 'Stop') : 'Record'}
        </Button>
      )}
      {onSelectMic && (
        <DeviceMenu
          audioInputs={audioInputs}
          videoInputs={videoInputs}
          selectedMicId={selectedMicId}
          selectedCamId={selectedCamId}
          onSelectMic={onSelectMic}
          onSelectCam={onSelectCam}
        />
      )}
      <Button
        type="button"
        variant="destructive"
        size="sm"
        aria-label="Leave huddle"
        onClick={onLeave}
        className="gap-1.5"
      >
        <PhoneOff className="size-4" aria-hidden="true" />
        Leave
      </Button>
    </div>
  );
}
