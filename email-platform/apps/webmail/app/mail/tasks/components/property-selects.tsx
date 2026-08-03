'use client';

/**
 * Inline property editors used across every view (rows, cards, peek panel). Each renders a
 * compact trigger and a dropdown; picking a value calls updateItemAction and refreshes the
 * router so all server-rendered views stay in sync.
 */

import { forwardRef, useTransition, type ButtonHTMLAttributes, type ReactNode } from 'react';
import {
  Checkbox,
  cn,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
} from '@email-platform/ui';
import { CalendarDays, Layers, Target, UserRound } from 'lucide-react';
import { PRIORITIES, PRIORITY_LABEL, type ItemVM, type Priority } from '../work-lib';
import { updateItemAction } from '../work-actions';
import { useWork } from './work-context';
import { LabelChip, MemberAvatar, MemberStack, PriorityIcon, StateDot } from './atoms';

function usePatch(
  itemId: string,
): [(patch: Parameters<typeof updateItemAction>[1]) => void, boolean] {
  const { refresh } = useWork();
  const [pending, startTransition] = useTransition();
  const apply = (patch: Parameters<typeof updateItemAction>[1]) =>
    startTransition(async () => {
      await updateItemAction(itemId, patch);
      refresh();
    });
  return [apply, pending];
}

interface TriggerChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  pending: boolean;
  label: string;
}

/**
 * Forwards ref + all props so Radix's DropdownMenuTrigger (asChild) can attach its open/close
 * handlers; clicks must not bubble to the row/card behind the chip (which opens the peek).
 */
const TriggerChip = forwardRef<HTMLButtonElement, TriggerChipProps>(function TriggerChip(
  { children, pending, label, className, onClick, ...rest },
  ref,
) {
  return (
    <button
      {...rest}
      ref={ref}
      type="button"
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(e);
      }}
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-md border border-border bg-card px-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
        pending && 'opacity-50',
        className,
      )}
    >
      {children}
    </button>
  );
});

export function StateSelect({ item }: { item: ItemVM }) {
  const { states } = useWork();
  const [apply, pending] = usePatch(item.id);
  const current = states.find((s) => s.id === item.stateId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <TriggerChip pending={pending} label={`State: ${current?.name ?? 'unknown'}`}>
          {current && <StateDot group={current.group} color={current.color} />}
          <span className="max-w-24 truncate">{current?.name ?? 'State'}</span>
        </TriggerChip>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>Change state</DropdownMenuLabel>
        {states.map((s) => (
          <DropdownMenuItem key={s.id} onSelect={() => apply({ stateId: s.id })}>
            <StateDot group={s.group} color={s.color} className="mr-2" />
            {s.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PrioritySelect({ item, iconOnly }: { item: ItemVM; iconOnly?: boolean }) {
  const [apply, pending] = usePatch(item.id);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <TriggerChip pending={pending} label={`Priority: ${PRIORITY_LABEL[item.priority]}`}>
          <PriorityIcon priority={item.priority} />
          {!iconOnly && item.priority !== 'none' && (
            <span className="capitalize">{item.priority}</span>
          )}
        </TriggerChip>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>Priority</DropdownMenuLabel>
        {PRIORITIES.map((p) => (
          <DropdownMenuItem key={p} onSelect={() => apply({ priority: p as Priority })}>
            <PriorityIcon priority={p} className="mr-2" />
            {PRIORITY_LABEL[p]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AssigneeSelect({ item }: { item: ItemVM }) {
  const { members } = useWork();
  const [apply, pending] = usePatch(item.id);
  const toggle = (id: string) => {
    const next = item.assigneeIds.includes(id)
      ? item.assigneeIds.filter((a) => a !== id)
      : [...item.assigneeIds, id];
    apply({ assigneeIds: next });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <TriggerChip pending={pending} label="Assignees">
          {item.assigneeIds.length > 0 ? (
            <MemberStack ids={item.assigneeIds} members={members} />
          ) : (
            <UserRound className="size-3.5" aria-hidden="true" />
          )}
        </TriggerChip>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>Assignees</DropdownMenuLabel>
        {members.map((m) => (
          <DropdownMenuCheckboxItem
            key={m.id}
            checked={item.assigneeIds.includes(m.id)}
            onSelect={(e) => {
              e.preventDefault();
              toggle(m.id);
            }}
          >
            <span className="mr-2 inline-flex">
              <MemberAvatar id={m.id} members={members} size="sm" />
            </span>
            {m.name}
          </DropdownMenuCheckboxItem>
        ))}
        {item.assigneeIds.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => apply({ assigneeIds: [] })}>
              Clear assignees
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function LabelSelect({ item }: { item: ItemVM }) {
  const { labels } = useWork();
  const [apply, pending] = usePatch(item.id);
  const active = labels.filter((l) => item.labelIds.includes(l.id));
  const toggle = (id: string) => {
    const next = item.labelIds.includes(id)
      ? item.labelIds.filter((l) => l !== id)
      : [...item.labelIds, id];
    apply({ labelIds: next });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <TriggerChip pending={pending} label="Labels">
          {active.length > 0 ? (
            <span className="flex max-w-40 items-center gap-1 overflow-hidden">
              {active.slice(0, 2).map((l) => (
                <LabelChip key={l.id} name={l.name} color={l.color} small />
              ))}
              {active.length > 2 && <span className="text-[10px]">+{active.length - 2}</span>}
            </span>
          ) : (
            <Layers className="size-3.5" aria-hidden="true" />
          )}
        </TriggerChip>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>Labels</DropdownMenuLabel>
        {labels.length === 0 && (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            No labels yet — add them in project settings.
          </p>
        )}
        {labels.map((l) => (
          <DropdownMenuCheckboxItem
            key={l.id}
            checked={item.labelIds.includes(l.id)}
            onSelect={(e) => {
              e.preventDefault();
              toggle(l.id);
            }}
          >
            <span className="mr-2 size-2 rounded-full" style={{ backgroundColor: l.color }} />
            {l.name}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function CycleSelect({ item }: { item: ItemVM }) {
  const { cycles } = useWork();
  const [apply, pending] = usePatch(item.id);
  const current = cycles.find((c) => c.id === item.cycleId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <TriggerChip pending={pending} label={`Cycle: ${current?.name ?? 'none'}`}>
          <Target className="size-3.5" aria-hidden="true" />
          <span className="max-w-24 truncate">{current?.name ?? 'Cycle'}</span>
        </TriggerChip>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>Cycle</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => apply({ cycleId: null })}>No cycle</DropdownMenuItem>
        {cycles.map((c) => (
          <DropdownMenuItem key={c.id} onSelect={() => apply({ cycleId: c.id })}>
            <Target className="mr-2 size-3.5" aria-hidden="true" />
            {c.name}
            {c.active && <span className="ml-2 text-[10px] text-emerald-500">active</span>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ModuleSelect({ item }: { item: ItemVM }) {
  const { modules } = useWork();
  const [apply, pending] = usePatch(item.id);
  const toggle = (id: string) => {
    const next = item.moduleIds.includes(id)
      ? item.moduleIds.filter((m) => m !== id)
      : [...item.moduleIds, id];
    apply({ moduleIds: next });
  };
  const active = modules.filter((m) => item.moduleIds.includes(m.id));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <TriggerChip pending={pending} label="Modules">
          <Layers className="size-3.5" aria-hidden="true" />
          <span className="max-w-28 truncate">
            {active.length ? active.map((m) => m.name).join(', ') : 'Module'}
          </span>
        </TriggerChip>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>Modules</DropdownMenuLabel>
        {modules.length === 0 && (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">No modules in this project.</p>
        )}
        {modules.map((m) => (
          <DropdownMenuCheckboxItem
            key={m.id}
            checked={item.moduleIds.includes(m.id)}
            onSelect={(e) => {
              e.preventDefault();
              toggle(m.id);
            }}
          >
            {m.name}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Start/due date editor with native date inputs (clear supported). */
export function DatesSelect({ item }: { item: ItemVM }) {
  const [apply, pending] = usePatch(item.id);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <TriggerChip pending={pending} label="Dates">
          <CalendarDays className="size-3.5" aria-hidden="true" />
          <span>
            {item.startDate || item.dueDate
              ? `${item.startDate ?? '…'} → ${item.dueDate ?? '…'}`
              : 'Dates'}
          </span>
        </TriggerChip>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60 p-3" onClick={(e) => e.stopPropagation()}>
        <div className="space-y-2">
          <label className="block text-xs text-muted-foreground">
            Start date
            <Input
              type="date"
              defaultValue={item.startDate ?? ''}
              className="mt-1 h-8"
              onChange={(e) => apply({ startDate: e.target.value || null })}
            />
          </label>
          <label className="block text-xs text-muted-foreground">
            Due date
            <Input
              type="date"
              defaultValue={item.dueDate ?? ''}
              className="mt-1 h-8"
              onChange={(e) => apply({ dueDate: e.target.value || null })}
            />
          </label>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Estimate points editor (0–8, none). */
export function EstimateSelect({ item }: { item: ItemVM }) {
  const [apply, pending] = usePatch(item.id);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <TriggerChip pending={pending} label="Estimate">
          <span className="font-mono text-[10px]">
            {item.estimate != null ? `${item.estimate}pt` : 'Est.'}
          </span>
        </TriggerChip>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>Estimate</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => apply({ estimate: null })}>None</DropdownMenuItem>
        {[1, 2, 3, 5, 8].map((n) => (
          <DropdownMenuItem key={n} onSelect={() => apply({ estimate: n })}>
            {n} point{n > 1 ? 's' : ''}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Checkbox used by the assignee filter etc. — kept here so views share one look. */
export function FilterCheck({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent">
      <Checkbox checked={checked} onCheckedChange={onChange} />
      {children}
    </label>
  );
}
