'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { GroupBy, GroupVM } from '../work-lib';
import { ItemRow } from './item-row';
import { QuickAdd } from './quick-add';

/** Grouped list: collapsible sections with inline rows and a quick-add per group. */
export function ListView({ groups, groupBy }: { groups: GroupVM[]; groupBy: GroupBy }) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="space-y-5 pb-8">
      {groups.map((group) => {
        const isCollapsed = collapsed.has(group.key);
        return (
          <section key={group.key} aria-label={group.label}>
            <button
              type="button"
              onClick={() => toggle(group.key)}
              className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-accent/50"
            >
              {isCollapsed ? (
                <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
              )}
              {group.color && (
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: group.color }}
                  aria-hidden="true"
                />
              )}
              <h3 className="text-sm font-medium">{group.label}</h3>
              <span className="text-xs text-muted-foreground">{group.items.length}</span>
            </button>
            {!isCollapsed && (
              <div className="mt-1 overflow-hidden rounded-xl border border-border">
                {group.items.map((item) => (
                  <ItemRow key={item.id} item={item} showState={groupBy !== 'state'} />
                ))}
                <div className="bg-card">
                  <QuickAdd
                    preset={
                      groupBy === 'state'
                        ? { stateId: group.key }
                        : groupBy === 'priority'
                          ? { priority: group.key as never }
                          : {}
                    }
                    compact
                  />
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
