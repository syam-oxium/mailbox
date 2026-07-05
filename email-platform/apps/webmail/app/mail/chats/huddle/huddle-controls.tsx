'use client';

import { Button, cn } from '@email-platform/ui';
import { Mic, MicOff, Monitor, MonitorOff, PhoneOff, Video, VideoOff } from 'lucide-react';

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
  onLeave: () => void;
}

/**
 * The huddle dock's action row (huddle plan §5.4, §7): mute, a camera on/off toggle (M2), and a leave
 * button. The camera toggle only renders when `onToggleVideo` is provided, so the M0 audio-only dock is
 * unchanged. Presentation only — the media/socket effects live in `use-huddle`. Uses `@email-platform/ui`
 * `Button`, not raw radix, so it inherits our beige/serif tokens.
 */
export function HuddleControls({
  muted,
  onToggleMute,
  videoOn = false,
  videoAvailable = true,
  onToggleVideo,
  screensharing = false,
  onToggleScreenshare,
  onLeave,
}: HuddleControlsProps) {
  return (
    <div className="flex shrink-0 items-center gap-2">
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
      {onToggleScreenshare && (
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
