import { screen, type BrowserWindow } from 'electron';
import { DEFAULT_WINDOW_BOUNDS, MIN_WINDOW_SIZE, type WindowBounds } from '../../shared/config';

/**
 * Remembering where the window was.
 *
 * The saved position has to be re-validated on every launch: a window restored onto a monitor that
 * has since been unplugged is invisible, and the user has no way to get it back short of deleting
 * the settings file. So a saved rectangle is only reused when it still intersects a connected
 * display.
 */

/** Whether a saved rectangle still lands on a display that exists right now. */
export function isOnScreen(bounds: WindowBounds, displays: Electron.Display[]): boolean {
  if (bounds.x === undefined || bounds.y === undefined) return true;
  return displays.some((display) => {
    const area = display.workArea;
    // Require the window's top-left region to overlap the display, not merely touch it, so a window
    // that is one pixel onto a screen is still treated as lost.
    const overlapX = bounds.x! < area.x + area.width && bounds.x! + bounds.width > area.x;
    const overlapY = bounds.y! < area.y + area.height && bounds.y! + bounds.height > area.y;
    return overlapX && overlapY;
  });
}

/** The bounds to open with: the saved ones when still valid, otherwise a centred default. */
export function usableBounds(saved: WindowBounds, displays: Electron.Display[]): WindowBounds {
  if (!isOnScreen(saved, displays)) {
    return { ...DEFAULT_WINDOW_BOUNDS, maximized: saved.maximized };
  }
  return {
    ...saved,
    width: Math.max(MIN_WINDOW_SIZE.width, saved.width),
    height: Math.max(MIN_WINDOW_SIZE.height, saved.height),
  };
}

/** Read the current geometry off a live window. */
export function captureBounds(window: BrowserWindow): WindowBounds {
  // While maximized/fullscreen, `getBounds` returns the screen rectangle — persisting that would
  // make "unmaximize" restore to a full-screen-sized window. `getNormalBounds` keeps the restored
  // rectangle instead.
  const { x, y, width, height } = window.getNormalBounds();
  return { x, y, width, height, maximized: window.isMaximized() };
}

/** Current displays, wrapped so callers do not import `screen` (which needs the app to be ready). */
export function currentDisplays(): Electron.Display[] {
  return screen.getAllDisplays();
}
