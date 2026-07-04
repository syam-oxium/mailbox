'use client';

import { Button, cn } from '@email-platform/ui';
import { Mic, MicOff, PhoneOff } from 'lucide-react';

export interface HuddleControlsProps {
  muted: boolean;
  onToggleMute: () => void;
  onLeave: () => void;
}

/**
 * The huddle dock's action row (huddle plan §5.4): a mute toggle and a leave button. Presentation
 * only — the media/socket effects live in `use-huddle`. Uses `@email-platform/ui` `Button`, not raw
 * radix, so it inherits our beige/serif tokens.
 */
export function HuddleControls({ muted, onToggleMute, onLeave }: HuddleControlsProps) {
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
