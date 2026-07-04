'use client';

import { Avatar, AvatarFallback, cn } from '@email-platform/ui';
import { MicOff } from 'lucide-react';
import { avatarClass, displayName, initials } from '@app/lib/ui-helpers';
import type { HuddleParticipantView } from './use-huddle';

export interface ParticipantTileProps {
  participant: HuddleParticipantView;
  /** True when THIS participant is currently speaking (only meaningful for self in M0). */
  speaking?: boolean;
}

/**
 * One person's tile in the huddle dock (huddle plan §5.4): a color-seeded avatar with a green
 * "speaking" ring, a muted overlay when their mic is off, and the friendly name. Pure presentation —
 * all state comes from `use-huddle`. Our beige/serif tokens, `@email-platform/ui` primitives only.
 */
export function ParticipantTile({ participant, speaking = false }: ParticipantTileProps) {
  const name = displayName(participant.email);
  return (
    <div className="flex w-14 shrink-0 flex-col items-center gap-1" title={name}>
      <span className="relative">
        <Avatar
          className={cn(
            'size-10 ring-2 ring-transparent transition-colors',
            speaking && !participant.muted && 'ring-emerald-500',
          )}
        >
          <AvatarFallback
            className={cn('text-[11px] font-semibold', avatarClass(participant.email))}
          >
            {initials(participant.email)}
          </AvatarFallback>
        </Avatar>
        {participant.muted && (
          <span
            className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-background text-muted-foreground ring-1 ring-border"
            aria-label={`${name} is muted`}
          >
            <MicOff className="size-2.5" aria-hidden="true" />
          </span>
        )}
      </span>
      <span className="max-w-full truncate text-[11px] text-muted-foreground">
        {participant.isSelf ? 'You' : name.split(' ')[0]}
      </span>
    </div>
  );
}
