'use client';

import { useState, type ReactNode, type UIEvent } from 'react';

/**
 * Compute the visible window for a fixed-row virtualized list.
 * Pure + exported so the windowing maths is unit-testable without a real browser.
 */
export function computeWindow(
  totalCount: number,
  itemHeight: number,
  viewportHeight: number,
  scrollTop: number,
  overscan = 3,
): { startIndex: number; endIndex: number; offsetY: number; totalHeight: number } {
  const totalHeight = totalCount * itemHeight;
  const first = Math.floor(scrollTop / itemHeight);
  const visible = Math.ceil(viewportHeight / itemHeight);
  const startIndex = Math.max(0, first - overscan);
  const endIndex = Math.min(totalCount - 1, first + visible + overscan);
  return { startIndex, endIndex, offsetY: startIndex * itemHeight, totalHeight };
}

/**
 * Virtualized list (Doc-2 UI-PERF-001, UI-QUEUE-005, UI-RISK-10): renders only the visible window
 * so the queue stays responsive at large message volumes. Exposes correct list semantics.
 */
export function VirtualList<T>({
  items,
  itemHeight,
  height,
  renderItem,
  getKey,
  ariaLabel,
}: {
  items: T[];
  itemHeight: number;
  height: number;
  renderItem: (item: T, index: number) => ReactNode;
  getKey: (item: T, index: number) => string;
  ariaLabel: string;
}) {
  const [scrollTop, setScrollTop] = useState(0);
  const { startIndex, endIndex, offsetY, totalHeight } = computeWindow(
    items.length,
    itemHeight,
    height,
    scrollTop,
  );
  const slice = items.slice(startIndex, endIndex + 1);

  return (
    <div
      role="list"
      aria-label={ariaLabel}
      aria-rowcount={items.length}
      style={{ height, overflowY: 'auto', position: 'relative' }}
      onScroll={(e: UIEvent<HTMLDivElement>) =>
        setScrollTop((e.target as HTMLDivElement).scrollTop)
      }
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        <div style={{ transform: `translateY(${offsetY}px)` }}>
          {slice.map((item, i) => (
            <div role="listitem" key={getKey(item, startIndex + i)} style={{ height: itemHeight }}>
              {renderItem(item, startIndex + i)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
