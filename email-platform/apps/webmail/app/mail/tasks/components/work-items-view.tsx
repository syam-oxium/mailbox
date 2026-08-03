'use client';

import { filterItems, groupItems, orderItems, type ViewConfig } from '../work-lib';
import { useWork } from './work-context';
import { ViewControls } from './view-controls';
import { BoardView } from './board-view';
import { ListView } from './list-view';
import { TableView } from './table-view';
import { CalendarView } from './calendar-view';
import { ItemPeek } from './item-peek';
import { NewItemButton } from './new-item-dialog';

/**
 * The work-items hub: filter/group/order the project's items per the URL-driven config and
 * render the selected view. The peek panel mounts here so every view can open it.
 */
export function WorkItemsView({ config }: { config: ViewConfig }) {
  const { items, states, labels, members, cycles, modules } = useWork();
  const visible = orderItems(filterItems(items, config.filters), config.orderBy);
  const groups = groupItems(visible, config.groupBy, { states, labels, members, cycles, modules });

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ViewControls config={config} />
        <NewItemButton />
      </div>
      <div className="min-h-0 flex-1">
        {config.view === 'board' && <BoardView groups={groups} groupBy={config.groupBy} />}
        {config.view === 'list' && <ListView groups={groups} groupBy={config.groupBy} />}
        {config.view === 'table' && <TableView items={visible} />}
        {config.view === 'calendar' && <CalendarView items={visible} />}
      </div>
      <ItemPeek />
    </div>
  );
}
