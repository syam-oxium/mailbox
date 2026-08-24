import { app, type BrowserWindow } from 'electron';
import { badgeDescription, badgeLabel, sanitizeCount } from '../../shared/badge';
import { renderOverlayIcon } from './overlay-icon';

/**
 * The unread badge on the dock (macOS) and the taskbar (Windows).
 *
 * Two entirely different mechanisms behind one call: macOS takes a string on the dock tile, while
 * Windows wants a small image overlaid on the taskbar button. Linux gets the Unity launcher count
 * where the desktop environment supports it, and nothing where it does not.
 */

/**
 * Show `count` unread on the OS. A count of 0 — or a disabled badge preference — clears it.
 *
 * `window` is only needed on Windows; on macOS the badge belongs to the app rather than a window,
 * so it survives closing the last window while the app keeps running in the background.
 */
export async function setUnreadBadge(
  window: BrowserWindow | null,
  rawCount: unknown,
  enabled: boolean,
): Promise<void> {
  const count = enabled ? sanitizeCount(rawCount) : 0;
  const label = badgeLabel(count);

  if (process.platform === 'darwin') {
    app.dock?.setBadge(label);
    return;
  }

  if (process.platform === 'win32') {
    if (!window || window.isDestroyed()) return;
    if (!label) {
      window.setOverlayIcon(null, '');
      return;
    }
    const image = await renderOverlayIcon(label);
    // A failed render leaves the previous overlay in place rather than clearing it — a slightly
    // stale count beats a badge that flickers away whenever rendering hiccups.
    if (image) window.setOverlayIcon(image, badgeDescription(count));
    return;
  }

  if (app.isUnityRunning?.()) app.setBadgeCount(count);
}
