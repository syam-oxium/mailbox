'use client';

import { cn } from '@email-platform/ui';
import type { ItemVM } from '../work-lib';
import { useWork } from './work-context';
import {
  AssigneeSelect,
  CycleSelect,
  DatesSelect,
  EstimateSelect,
  LabelSelect,
  ModuleSelect,
  PrioritySelect,
  StateSelect,
} from './property-selects';
import { QuickAdd } from './quick-add';

const HEADERS = [
  'Item',
  'Title',
  'State',
  'Priority',
  'Assignees',
  'Labels',
  'Cycle',
  'Modules',
  'Dates',
  'Est.',
];

/** Spreadsheet view: every property editable inline, one row per item. */
export function TableView({ items }: { items: ItemVM[] }) {
  const { openItem } = useWork();
  return (
    <div className="overflow-auto rounded-xl border border-border pb-2 scrollbar-soft">
      <table className="w-full min-w-[64rem] border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/50 text-left text-xs text-muted-foreground">
            {HEADERS.map((h) => (
              <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.id}
              className={cn('border-b border-border bg-card transition-colors hover:bg-accent/40')}
            >
              <td className="px-3 py-1.5">
                <button
                  type="button"
                  onClick={() => openItem(item.id)}
                  className="font-mono text-[11px] text-muted-foreground hover:text-foreground hover:underline"
                >
                  {item.key}
                </button>
              </td>
              <td className="max-w-64 px-3 py-1.5">
                <button
                  type="button"
                  onClick={() => openItem(item.id)}
                  className="block max-w-full truncate text-left font-medium hover:underline"
                >
                  {item.title}
                </button>
              </td>
              <td className="px-3 py-1.5">
                <StateSelect item={item} />
              </td>
              <td className="px-3 py-1.5">
                <PrioritySelect item={item} />
              </td>
              <td className="px-3 py-1.5">
                <AssigneeSelect item={item} />
              </td>
              <td className="px-3 py-1.5">
                <LabelSelect item={item} />
              </td>
              <td className="px-3 py-1.5">
                <CycleSelect item={item} />
              </td>
              <td className="px-3 py-1.5">
                <ModuleSelect item={item} />
              </td>
              <td className="px-3 py-1.5">
                <DatesSelect item={item} />
              </td>
              <td className="px-3 py-1.5">
                <EstimateSelect item={item} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="bg-card px-2 py-1">
        <QuickAdd preset={{}} compact />
      </div>
    </div>
  );
}
