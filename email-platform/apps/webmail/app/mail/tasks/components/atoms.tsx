'use client';

import { Avatar, AvatarFallback, Badge, cn } from '@email-platform/ui';
import { AlertOctagon, Ban, Circle, CircleDashed, CircleDot, CircleCheck } from 'lucide-react';
import {
  displayName,
  initialsOf,
  shortDate,
  type MemberVM,
  type Priority,
  type StateGroup,
  type StateVM,
} from '../work-lib';

/** Project avatar: emoji/letter glyph on the project's accent color. */
export function ProjectGlyph({
  name,
  color,
  icon,
  size = 'md',
}: {
  name: string;
  color: string;
  icon?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = { sm: 'size-5 text-[10px]', md: 'size-7 text-sm', lg: 'size-10 text-lg' };
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-lg font-medium text-white',
        sizes[size],
      )}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {icon || name.charAt(0).toUpperCase()}
    </span>
  );
}

/** State dot in the group's shape language (dashed = backlog, ring = todo, dot = started…). */
export function StateDot({
  group,
  color,
  className,
}: {
  group: StateGroup;
  color: string;
  className?: string;
}) {
  const cls = cn('size-3.5 shrink-0', className);
  const style = { color };
  switch (group) {
    case 'backlog':
      return <CircleDashed className={cls} style={style} aria-hidden="true" />;
    case 'unstarted':
      return <Circle className={cls} style={style} aria-hidden="true" />;
    case 'started':
      return <CircleDot className={cls} style={style} aria-hidden="true" />;
    case 'completed':
      return <CircleCheck className={cls} style={style} aria-hidden="true" />;
    default:
      return <Ban className={cls} style={style} aria-hidden="true" />;
  }
}

export function StateChip({ state }: { state: StateVM }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <StateDot group={state.group} color={state.color} />
      {state.name}
    </span>
  );
}

/** Priority glyph: signal bars for high/medium/low, octagon for urgent, faint bars for none. */
export function PriorityIcon({ priority, className }: { priority: Priority; className?: string }) {
  if (priority === 'urgent') {
    return (
      <AlertOctagon
        className={cn('size-3.5 shrink-0 text-red-500', className)}
        aria-hidden="true"
      />
    );
  }
  const lit = priority === 'high' ? 3 : priority === 'medium' ? 2 : priority === 'low' ? 1 : 0;
  const color =
    lit === 0 ? 'currentColor' : lit === 3 ? '#f97316' : lit === 2 ? '#f59e0b' : '#84cc16';
  return (
    <svg
      viewBox="0 0 14 14"
      className={cn('size-3.5 shrink-0', lit === 0 && 'text-muted-foreground/50', className)}
      aria-hidden="true"
    >
      {[0, 1, 2].map((bar) => (
        <rect
          key={bar}
          x={1 + bar * 4.5}
          y={9 - bar * 3.5}
          width="3"
          height={4 + bar * 3.5}
          rx="1"
          fill={bar < lit ? color : 'currentColor'}
          opacity={bar < lit ? 1 : 0.25}
        />
      ))}
    </svg>
  );
}

/** Initials avatar for one member id. */
export function MemberAvatar({
  id,
  members,
  size = 'md',
  className,
}: {
  id: string;
  members: MemberVM[];
  size?: 'sm' | 'md';
  className?: string;
}) {
  const name = displayName(
    members.find((m) => m.id === id),
    id,
  );
  return (
    <Avatar
      className={cn(size === 'sm' ? 'size-5' : 'size-6', 'border border-background', className)}
    >
      <AvatarFallback
        className={cn('bg-primary/10 text-primary', size === 'sm' ? 'text-[9px]' : 'text-[10px]')}
      >
        {initialsOf(name)}
      </AvatarFallback>
    </Avatar>
  );
}

/** Overlapping avatar stack (max 3 + counter). */
export function MemberStack({ ids, members }: { ids: string[]; members: MemberVM[] }) {
  if (ids.length === 0) return null;
  const shown = ids.slice(0, 3);
  return (
    <span className="flex -space-x-1.5">
      {shown.map((id) => (
        <MemberAvatar key={id} id={id} members={members} size="sm" />
      ))}
      {ids.length > shown.length && (
        <span className="z-10 inline-flex size-5 items-center justify-center rounded-full border border-background bg-muted text-[9px] text-muted-foreground">
          +{ids.length - shown.length}
        </span>
      )}
    </span>
  );
}

export function LabelChip({
  name,
  color,
  small,
}: {
  name: string;
  color: string;
  small?: boolean;
}) {
  return (
    <Badge
      variant="outline"
      className={cn(
        'gap-1 border-border font-normal text-muted-foreground',
        small && 'px-1.5 py-0 text-[10px]',
      )}
    >
      <span
        className="size-1.5 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      {name}
    </Badge>
  );
}

/** Due-date chip; red when overdue. shortDate is deterministic — never locale-formatted —
 *  because this renders on the server and would otherwise hydration-mismatch. */
export function DueChip({ date, overdue }: { date: string | null; overdue: boolean }) {
  if (!date) return null;
  const text = shortDate(date) ?? date;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border border-border px-1.5 py-0.5 text-[10px]',
        overdue ? 'border-red-500/40 text-red-500' : 'text-muted-foreground',
      )}
    >
      {text}
    </span>
  );
}
