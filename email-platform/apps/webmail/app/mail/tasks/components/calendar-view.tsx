'use client';

import { useMemo, useState, useTransition } from 'react';
import { Button, cn } from '@email-platform/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { monthYearLabel, type ItemVM } from '../work-lib';
import { updateItemAction } from '../work-actions';
import { useWork } from './work-context';
import { PriorityIcon } from './atoms';

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Month grid keyed on due date; items are draggable between days to reschedule. */
export function CalendarView({ items }: { items: ItemVM[] }) {
  const { openItem, refresh } = useWork();
  const [anchor, setAnchor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const days = useMemo(() => {
    const first = new Date(anchor);
    const start = new Date(first);
    start.setDate(first.getDate() - ((first.getDay() + 6) % 7)); // Monday-start grid
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [anchor]);

  const byDay = useMemo(() => {
    const map = new Map<string, ItemVM[]>();
    for (const item of items) {
      if (!item.dueDate) continue;
      map.set(item.dueDate, [...(map.get(item.dueDate) ?? []), item]);
    }
    return map;
  }, [items]);

  const todayKey = ymd(new Date());
  // Deterministic label (not toLocaleDateString) — this renders during SSR too.
  const monthLabel = monthYearLabel(anchor.getFullYear(), anchor.getMonth());
  const undated = items.filter((i) => !i.dueDate).length;

  const dropOn = (dayKey: string) => (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const itemId = e.dataTransfer.getData('text/work-item');
    if (!itemId) return;
    startTransition(async () => {
      await updateItemAction(itemId, { dueDate: dayKey });
      refresh();
    });
  };

  return (
    <div className="flex h-full flex-col pb-4">
      <div className="mb-3 flex items-center gap-2">
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Previous month"
          onClick={() => setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1))}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Next month"
          onClick={() => setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1))}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <h3 className="text-sm font-medium">{monthLabel}</h3>
        {undated > 0 && (
          <span className="ml-auto text-xs text-muted-foreground">
            {undated} item{undated > 1 ? 's' : ''} without a due date
          </span>
        )}
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-border bg-border text-xs">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="bg-muted/60 px-2 py-1.5 font-medium text-muted-foreground">
            {d}
          </div>
        ))}
        {days.map((day) => {
          const key = ymd(day);
          const inMonth = day.getMonth() === anchor.getMonth();
          const dayItems = byDay.get(key) ?? [];
          return (
            <div
              key={key}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(key);
              }}
              onDragLeave={() => setDragOver((cur) => (cur === key ? null : cur))}
              onDrop={dropOn(key)}
              className={cn(
                'min-h-24 bg-card p-1.5',
                !inMonth && 'bg-muted/30 text-muted-foreground',
                dragOver === key && 'bg-primary/5 ring-1 ring-inset ring-primary/40',
              )}
            >
              <span
                className={cn(
                  'inline-flex size-5 items-center justify-center rounded-full',
                  key === todayKey && 'bg-primary text-primary-foreground',
                )}
              >
                {day.getDate()}
              </span>
              <div className="mt-1 space-y-1">
                {dayItems.slice(0, 3).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/work-item', item.id);
                    }}
                    onClick={() => openItem(item.id)}
                    className={cn(
                      'flex w-full items-center gap-1 truncate rounded-md border border-border bg-background px-1.5 py-1 text-left hover:bg-accent',
                      item.overdue && 'border-red-500/40',
                    )}
                  >
                    <PriorityIcon priority={item.priority} className="size-3" />
                    <span className="truncate">{item.title}</span>
                  </button>
                ))}
                {dayItems.length > 3 && (
                  <p className="px-1 text-[10px] text-muted-foreground">
                    +{dayItems.length - 3} more
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
