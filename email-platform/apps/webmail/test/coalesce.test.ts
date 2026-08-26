import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCoalescer } from '@app/lib/coalesce';

/**
 * Guards the cost of a mail burst. Each route refresh re-runs the mail layout's server work — every
 * folder listing, external accounts, identity, settings — so one call per delivered message is the
 * difference between one re-render and ten.
 */
describe('createCoalescer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('collapses a burst into a single trailing call', () => {
    const run = vi.fn();
    const c = createCoalescer(run, 500);
    for (let i = 0; i < 10; i += 1) c.schedule();
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('waits for the burst to settle rather than firing on the first call', () => {
    // Leading-edge would report counts that the rest of the burst immediately invalidates.
    const run = vi.fn();
    const c = createCoalescer(run, 500);
    c.schedule();
    vi.advanceTimersByTime(400);
    c.schedule();
    vi.advanceTimersByTime(400);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs again for a later, separate burst', () => {
    const run = vi.fn();
    const c = createCoalescer(run, 500);
    c.schedule();
    vi.advanceTimersByTime(500);
    c.schedule();
    vi.advanceTimersByTime(500);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('cancel drops a pending call, so unmount cannot refresh a dead component', () => {
    const run = vi.fn();
    const c = createCoalescer(run, 500);
    c.schedule();
    c.cancel();
    vi.advanceTimersByTime(5000);
    expect(run).not.toHaveBeenCalled();
  });

  it('cancel is safe with nothing pending', () => {
    const c = createCoalescer(vi.fn(), 500);
    expect(() => {
      c.cancel();
      c.cancel();
    }).not.toThrow();
  });
});
