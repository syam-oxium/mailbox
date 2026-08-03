'use client';

import { cn } from '@email-platform/ui';
import { GitBranch } from 'lucide-react';
import type { ItemVM } from '../work-lib';
import { useWork } from './work-context';
import { DueChip } from './atoms';
import {
  AssigneeSelect,
  DatesSelect,
  LabelSelect,
  PrioritySelect,
  StateSelect,
} from './property-selects';

/** One list row: key • priority • title • inline property editors. Click opens the peek panel. */
export function ItemRow({ item, showState = true }: { item: ItemVM; showState?: boolean }) {
  const { openItem } = useWork();
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => openItem(item.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') openItem(item.id);
      }}
      className={cn(
        'group flex items-center gap-3 border-b border-border bg-card px-3 py-2 text-sm transition-colors',
        'cursor-pointer hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
      )}
    >
      <span className="w-16 shrink-0 font-mono text-[11px] text-muted-foreground">{item.key}</span>
      <PrioritySelect item={item} iconOnly />
      <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
      {item.subCount > 0 && (
        <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
          <GitBranch className="size-3" aria-hidden="true" />
          {item.subCount}
        </span>
      )}
      <div className="hidden items-center gap-1.5 md:flex" onClick={(e) => e.stopPropagation()}>
        {showState && <StateSelect item={item} />}
        <LabelSelect item={item} />
        <DatesSelect item={item} />
        <AssigneeSelect item={item} />
      </div>
      <span className="md:hidden">
        <DueChip date={item.dueDate} overdue={item.overdue} />
      </span>
    </div>
  );
}

/** Board card: compact vertical layout for kanban columns. */
export function ItemCard({ item, draggable }: { item: ItemVM; draggable?: boolean }) {
  const { openItem } = useWork();
  return (
    <div
      role="button"
      tabIndex={0}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/work-item', item.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => openItem(item.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') openItem(item.id);
      }}
      className={cn(
        'group cursor-pointer space-y-2 rounded-xl border border-border bg-card p-3 shadow-soft transition-shadow',
        'hover:shadow-card focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
        item.completedAt && 'opacity-70',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] text-muted-foreground">{item.key}</span>
        {item.subCount > 0 && (
          <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
            <GitBranch className="size-3" aria-hidden="true" />
            {item.subCount}
          </span>
        )}
      </div>
      <p className="line-clamp-2 text-sm font-medium leading-snug">{item.title}</p>
      <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
        <PrioritySelect item={item} iconOnly />
        <StateSelect item={item} />
        <LabelSelect item={item} />
        <DueChip date={item.dueDate} overdue={item.overdue} />
        <span className="ml-auto">
          <AssigneeSelect item={item} />
        </span>
      </div>
    </div>
  );
}
