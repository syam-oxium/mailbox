'use client';

import { useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Badge,
  Button,
  cn,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
} from '@email-platform/ui';
import {
  ArrowUpDown,
  CalendarDays,
  Columns3,
  Filter,
  LayoutList,
  Rows3,
  Table2,
  X,
} from 'lucide-react';
import {
  activeFilterCount,
  PRIORITIES,
  PRIORITY_LABEL,
  viewConfigParams,
  type GroupBy,
  type OrderBy,
  type Priority,
  type ViewConfig,
  type ViewKind,
} from '../work-lib';
import { useWork } from './work-context';
import { PriorityIcon, StateDot } from './atoms';

const VIEWS: Array<{ kind: ViewKind; label: string; icon: typeof Rows3 }> = [
  { kind: 'board', label: 'Board', icon: Columns3 },
  { kind: 'list', label: 'List', icon: Rows3 },
  { kind: 'table', label: 'Table', icon: Table2 },
  { kind: 'calendar', label: 'Calendar', icon: CalendarDays },
];

const GROUPS: Array<{ value: GroupBy; label: string }> = [
  { value: 'state', label: 'State' },
  { value: 'priority', label: 'Priority' },
  { value: 'assignee', label: 'Assignee' },
  { value: 'label', label: 'Label' },
  { value: 'cycle', label: 'Cycle' },
  { value: 'module', label: 'Module' },
  { value: 'none', label: 'None' },
];

const ORDERS: Array<{ value: OrderBy; label: string }> = [
  { value: 'manual', label: 'Default (key)' },
  { value: 'priority', label: 'Priority' },
  { value: 'due', label: 'Due date' },
  { value: 'created', label: 'Newest' },
  { value: 'updated', label: 'Recently updated' },
];

/**
 * View switcher + group/order pickers + filter dropdowns. All state lives in the URL so views
 * are shareable and survive refresh; changes replace the route (no history spam).
 */
export function ViewControls({ config }: { config: ViewConfig }) {
  const router = useRouter();
  const pathname = usePathname();
  const { states, labels, members } = useWork();

  const push = useCallback(
    (next: ViewConfig) => {
      const params = viewConfigParams(next).toString();
      router.replace(params ? `${pathname}?${params}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  const setFilters = (patch: Partial<ViewConfig['filters']>) =>
    push({ ...config, filters: { ...config.filters, ...patch } });
  const toggleIn = (list: string[], value: string) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  const filterCount = activeFilterCount(config.filters);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center rounded-lg border border-border bg-card p-0.5">
        {VIEWS.map(({ kind, label, icon: Icon }) => (
          <button
            key={kind}
            type="button"
            aria-label={`${label} view`}
            aria-pressed={config.view === kind}
            onClick={() => push({ ...config, view: kind })}
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs transition-colors',
              config.view === kind
                ? 'bg-primary text-primary-foreground shadow-soft'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
            <LayoutList className="size-3.5" aria-hidden="true" />
            Group: {GROUPS.find((g) => g.value === config.groupBy)?.label}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuLabel>Group by</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={config.groupBy}
            onValueChange={(v) => push({ ...config, groupBy: v as GroupBy })}
          >
            {GROUPS.map((g) => (
              <DropdownMenuRadioItem key={g.value} value={g.value}>
                {g.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
            <ArrowUpDown className="size-3.5" aria-hidden="true" />
            {ORDERS.find((o) => o.value === config.orderBy)?.label}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuLabel>Order by</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={config.orderBy}
            onValueChange={(v) => push({ ...config, orderBy: v as OrderBy })}
          >
            {ORDERS.map((o) => (
              <DropdownMenuRadioItem key={o.value} value={o.value}>
                {o.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
            <Filter className="size-3.5" aria-hidden="true" />
            Filters
            {filterCount > 0 && (
              <Badge className="ml-0.5 h-4 rounded-full px-1.5 text-[10px]">{filterCount}</Badge>
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-96 w-60 overflow-y-auto">
          <DropdownMenuLabel>State</DropdownMenuLabel>
          {states.map((s) => (
            <DropdownMenuCheckboxItem
              key={s.id}
              checked={config.filters.states.includes(s.id)}
              onSelect={(e) => {
                e.preventDefault();
                setFilters({ states: toggleIn(config.filters.states, s.id) });
              }}
            >
              <StateDot group={s.group} color={s.color} className="mr-2" />
              {s.name}
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Priority</DropdownMenuLabel>
          {PRIORITIES.map((p) => (
            <DropdownMenuCheckboxItem
              key={p}
              checked={config.filters.priorities.includes(p as Priority)}
              onSelect={(e) => {
                e.preventDefault();
                setFilters({
                  priorities: toggleIn(config.filters.priorities, p) as Priority[],
                });
              }}
            >
              <PriorityIcon priority={p} className="mr-2" />
              {PRIORITY_LABEL[p]}
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Assignee</DropdownMenuLabel>
          {members.map((m) => (
            <DropdownMenuCheckboxItem
              key={m.id}
              checked={config.filters.assignees.includes(m.id)}
              onSelect={(e) => {
                e.preventDefault();
                setFilters({ assignees: toggleIn(config.filters.assignees, m.id) });
              }}
            >
              {m.name}
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuCheckboxItem
            checked={config.filters.assignees.includes('none')}
            onSelect={(e) => {
              e.preventDefault();
              setFilters({ assignees: toggleIn(config.filters.assignees, 'none') });
            }}
          >
            Unassigned
          </DropdownMenuCheckboxItem>
          {labels.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Label</DropdownMenuLabel>
              {labels.map((l) => (
                <DropdownMenuCheckboxItem
                  key={l.id}
                  checked={config.filters.labels.includes(l.id)}
                  onSelect={(e) => {
                    e.preventDefault();
                    setFilters({ labels: toggleIn(config.filters.labels, l.id) });
                  }}
                >
                  <span className="mr-2 size-2 rounded-full" style={{ backgroundColor: l.color }} />
                  {l.name}
                </DropdownMenuCheckboxItem>
              ))}
            </>
          )}
          {filterCount > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  setFilters({ states: [], priorities: [], assignees: [], labels: [], query: '' })
                }
              >
                <X className="mr-2 size-3.5" aria-hidden="true" />
                Clear all filters
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Input
        defaultValue={config.filters.query}
        key={config.filters.query || 'empty'}
        placeholder="Search items…"
        aria-label="Search work items"
        className="h-8 w-40 text-xs"
        onKeyDown={(e) => {
          if (e.key === 'Enter') setFilters({ query: (e.target as HTMLInputElement).value });
        }}
        onBlur={(e) => {
          if (e.target.value !== config.filters.query) setFilters({ query: e.target.value });
        }}
      />
    </div>
  );
}
