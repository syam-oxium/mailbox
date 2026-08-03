'use client';

import { useState, useTransition } from 'react';
import { cn } from '@email-platform/ui';
import type { CreateItemInput, GroupBy, GroupVM } from '../work-lib';
import { updateItemAction } from '../work-actions';
import { useWork } from './work-context';
import { ItemCard } from './item-row';
import { QuickAdd } from './quick-add';

/** The patch applied when a card is dropped on (or quick-added to) a group's column. */
function bucketPatch(groupBy: GroupBy, key: string): CreateItemInput | null {
  const none = key === 'none';
  switch (groupBy) {
    case 'state':
      return { stateId: key };
    case 'priority':
      return { priority: key as CreateItemInput['priority'] };
    case 'assignee':
      return { assigneeIds: none ? [] : [key] };
    case 'label':
      return { labelIds: none ? [] : [key] };
    case 'cycle':
      return { cycleId: none ? null : key };
    case 'module':
      return { moduleIds: none ? [] : [key] };
    default:
      return null;
  }
}

/** Kanban board: one column per group, HTML5 drag & drop between columns. */
export function BoardView({ groups, groupBy }: { groups: GroupVM[]; groupBy: GroupBy }) {
  const { refresh } = useWork();
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const onDrop = (groupKey: string) => (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const itemId = e.dataTransfer.getData('text/work-item');
    const patch = bucketPatch(groupBy, groupKey);
    if (!itemId || !patch) return;
    startTransition(async () => {
      await updateItemAction(itemId, patch);
      refresh();
    });
  };

  return (
    <div className="flex h-full gap-4 overflow-x-auto pb-4 scrollbar-soft">
      {groups.map((group) => (
        <section
          key={group.key}
          aria-label={group.label}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setDragOver(group.key);
          }}
          onDragLeave={() => setDragOver((cur) => (cur === group.key ? null : cur))}
          onDrop={onDrop(group.key)}
          className={cn(
            'flex h-full w-72 shrink-0 flex-col rounded-2xl border border-border bg-muted/40 transition-colors',
            dragOver === group.key && 'border-primary/50 bg-primary/5',
          )}
        >
          <header className="flex items-center gap-2 px-3 py-2.5">
            {group.color && (
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: group.color }}
                aria-hidden="true"
              />
            )}
            <h3 className="text-sm font-medium">{group.label}</h3>
            <span className="text-xs text-muted-foreground">{group.items.length}</span>
          </header>
          <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2 scrollbar-soft">
            {group.items.map((item) => (
              <ItemCard key={item.id} item={item} draggable />
            ))}
            <QuickAdd preset={bucketPatch(groupBy, group.key) ?? {}} compact />
          </div>
        </section>
      ))}
    </div>
  );
}
