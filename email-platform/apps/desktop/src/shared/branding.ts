/**
 * Brand + identity constants for the desktop client.
 *
 * Kept in one place because these strings leak into a surprising number of surfaces — the window
 * title, the app menu, the installer, the user-agent suffix, the protocol scheme and the config
 * directory name — and a rename that misses one of them is a support ticket.
 */

/** Product name shown to the user (menus, window title, installer). */
export const APP_NAME = 'Threadbox';

/** Reverse-DNS application id. Also the macOS bundle id and the Windows AppUserModelID. */
export const APP_ID = 'space.threadbox.desktop';

/** Custom URL scheme the app registers, e.g. `threadbox://mail/Inbox`. */
export const APP_PROTOCOL = 'threadbox';

/**
 * Appended to the Chromium user-agent so the web app can tell a desktop shell from a browser tab
 * (feature-detect on `navigator.userAgent.includes('Threadbox-Desktop')`). Deliberately a SUFFIX:
 * replacing the UA wholesale breaks server-side browser detection and some OAuth providers.
 */
export const USER_AGENT_SUFFIX = 'Threadbox-Desktop';
