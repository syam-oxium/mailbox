/**
 * Talking to the Threadbox desktop shell from the web app.
 *
 * The shell injects `window.threadbox` (see apps/desktop) before the page loads. Everything here is
 * feature-detected and returns harmlessly when it is absent, because the SAME build runs in a plain
 * browser tab — the desktop app loads the deployed site rather than a separate bundle.
 *
 * Kept deliberately thin: no imports from the desktop package, only the shape of the two calls the
 * web app makes. A shared type would couple a deployed web build to a desktop version the user may
 * not have updated yet.
 */

interface DesktopBridge {
  isDesktop: true;
  setUnreadCount?: (count: number) => void;
  openExternal?: (url: string) => void;
}

function bridge(): DesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { threadbox?: DesktopBridge }).threadbox;
  return candidate?.isDesktop ? candidate : null;
}

/** Whether the page is running inside the desktop shell. */
export function isDesktopApp(): boolean {
  return bridge() !== null;
}

/**
 * Mirror the unread count onto the dock badge (macOS) / taskbar overlay (Windows).
 *
 * A no-op in a browser tab, where the equivalent is the favicon and the OS has no idea the app
 * exists.
 */
export function reportUnreadCount(count: number): void {
  const api = bridge();
  if (!api?.setUnreadCount) return;
  api.setUnreadCount(Number.isFinite(count) && count > 0 ? Math.floor(count) : 0);
}

/** The unread total the badge should show: the Inbox only, matching what the sidebar highlights. */
export function inboxUnread(folders: readonly { name: string; unread: number }[]): number {
  return folders.find((folder) => folder.name === 'Inbox')?.unread ?? 0;
}
