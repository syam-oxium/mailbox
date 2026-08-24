import { describe, expect, it } from 'vitest';
import { isOnScreen, usableBounds } from '../../src/main/windows/window-state';
import { DEFAULT_WINDOW_BOUNDS, MIN_WINDOW_SIZE } from '../../src/shared/config';

/** Minimal stand-in for `Electron.Display` — only `workArea` is consulted. */
function display(x: number, y: number, width: number, height: number): Electron.Display {
  return { workArea: { x, y, width, height } } as Electron.Display;
}

const laptop = display(0, 0, 1512, 945);
const external = display(1512, -200, 2560, 1440);

describe('isOnScreen', () => {
  it('accepts a window sitting on the built-in display', () => {
    expect(
      isOnScreen({ x: 100, y: 100, width: 1200, height: 800, maximized: false }, [laptop]),
    ).toBe(true);
  });

  it('accepts a window on a second display that is still connected', () => {
    expect(
      isOnScreen({ x: 2000, y: 0, width: 1200, height: 800, maximized: false }, [laptop, external]),
    ).toBe(true);
  });

  it('rejects a window on a display that has been unplugged', () => {
    // This is the case that strands users: the app restores off-screen and looks like it did not
    // launch at all.
    expect(
      isOnScreen({ x: 2000, y: 0, width: 1200, height: 800, maximized: false }, [laptop]),
    ).toBe(false);
  });

  it('treats bounds with no saved position as valid', () => {
    expect(isOnScreen({ width: 1200, height: 800, maximized: false }, [laptop])).toBe(true);
  });
});

describe('usableBounds', () => {
  it('reuses valid saved geometry', () => {
    const saved = { x: 40, y: 60, width: 1300, height: 860, maximized: false };
    expect(usableBounds(saved, [laptop])).toEqual(saved);
  });

  it('falls back to a centred default when the saved display is gone, keeping maximized', () => {
    const saved = { x: 4000, y: 0, width: 1300, height: 860, maximized: true };
    expect(usableBounds(saved, [laptop])).toEqual({ ...DEFAULT_WINDOW_BOUNDS, maximized: true });
  });

  it('enforces the minimum size on a saved rectangle that is too small', () => {
    const result = usableBounds({ x: 0, y: 0, width: 300, height: 200, maximized: false }, [
      laptop,
    ]);
    expect(result.width).toBe(MIN_WINDOW_SIZE.width);
    expect(result.height).toBe(MIN_WINDOW_SIZE.height);
  });
});
