import { APP_NAME } from './branding';

/**
 * The desktop client's persisted settings and the pure helpers that transform them.
 *
 * Everything here is deliberately free of Electron imports so it can be unit-tested in plain Node
 * and reused from the preload bridge. Updates return NEW objects — the config is never mutated in
 * place, so a reader that captured a snapshot keeps seeing a consistent one.
 */

/** Saved window geometry, restored on next launch. */
export interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized: boolean;
}

export interface DesktopConfig {
  /** Origin of the Threadbox server this install talks to, without a trailing slash. */
  serverUrl: string;
  /** Main window geometry from the last session. */
  bounds: WindowBounds;
  /** Keep running in the tray / dock after the last window is closed. */
  runInBackground: boolean;
  /** Launch the app when the user signs in to the OS. */
  launchAtLogin: boolean;
  /** Mirror unread mail onto the dock badge (macOS) / taskbar overlay (Windows). */
  showBadge: boolean;
  /** Ask where to save each download instead of dropping it in the Downloads folder. */
  askWhereToSaveDownloads: boolean;
  /** Check for updates on launch and in the background. */
  autoUpdate: boolean;
}

/**
 * Servers probed on first run, in order. `threadbox.space` is the product domain; the historical
 * `threadmail.space` deployment is kept as a fallback so an install works during the changeover
 * instead of landing the user on an error page.
 */
export const KNOWN_SERVERS: readonly string[] = [
  'https://threadbox.space',
  'https://threadmail.space',
];

export const DEFAULT_WINDOW_BOUNDS: WindowBounds = {
  width: 1440,
  height: 900,
  maximized: false,
};

/** Smallest window the shell still lays out correctly (the web app's `md` breakpoint plus chrome). */
export const MIN_WINDOW_SIZE = { width: 880, height: 600 } as const;

export const DEFAULT_CONFIG: DesktopConfig = {
  serverUrl: KNOWN_SERVERS[0] as string,
  bounds: DEFAULT_WINDOW_BOUNDS,
  runInBackground: true,
  launchAtLogin: false,
  showBadge: true,
  askWhereToSaveDownloads: false,
  autoUpdate: true,
};

/** Directory name used under the OS config root (`~/Library/Application Support/<name>` etc.). */
export const CONFIG_DIR_NAME = APP_NAME;
export const CONFIG_FILE_NAME = 'settings.json';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickBoolean(source: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const value = source[key];
  return typeof value === 'boolean' ? value : fallback;
}

function parseBounds(value: unknown): WindowBounds {
  if (!isPlainObject(value)) return DEFAULT_WINDOW_BOUNDS;
  const width = typeof value.width === 'number' ? value.width : DEFAULT_WINDOW_BOUNDS.width;
  const height = typeof value.height === 'number' ? value.height : DEFAULT_WINDOW_BOUNDS.height;
  return {
    ...(typeof value.x === 'number' ? { x: value.x } : {}),
    ...(typeof value.y === 'number' ? { y: value.y } : {}),
    width: Math.max(MIN_WINDOW_SIZE.width, Math.round(width)),
    height: Math.max(MIN_WINDOW_SIZE.height, Math.round(height)),
    maximized: value.maximized === true,
  };
}

/**
 * Coerce whatever is on disk into a valid config. A settings file can be hand-edited, truncated by
 * a crash, or written by an older version, so every field falls back independently rather than the
 * whole file being discarded on one bad key.
 */
export function parseConfig(raw: unknown): DesktopConfig {
  if (!isPlainObject(raw)) return DEFAULT_CONFIG;
  const serverUrl = normalizeServerUrl(
    typeof raw.serverUrl === 'string' ? raw.serverUrl : DEFAULT_CONFIG.serverUrl,
  );
  return {
    serverUrl: serverUrl ?? DEFAULT_CONFIG.serverUrl,
    bounds: parseBounds(raw.bounds),
    runInBackground: pickBoolean(raw, 'runInBackground', DEFAULT_CONFIG.runInBackground),
    launchAtLogin: pickBoolean(raw, 'launchAtLogin', DEFAULT_CONFIG.launchAtLogin),
    showBadge: pickBoolean(raw, 'showBadge', DEFAULT_CONFIG.showBadge),
    askWhereToSaveDownloads: pickBoolean(
      raw,
      'askWhereToSaveDownloads',
      DEFAULT_CONFIG.askWhereToSaveDownloads,
    ),
    autoUpdate: pickBoolean(raw, 'autoUpdate', DEFAULT_CONFIG.autoUpdate),
  };
}

/**
 * Normalize a user-supplied server address to a bare `scheme://host[:port]` origin, or null when it
 * is not a usable web origin. Anything but http/https is rejected: the shell grants the loaded
 * origin camera, microphone and notification access, so `file://` or a custom scheme must never
 * reach it.
 */
export function normalizeServerUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!url.hostname) return null;
  return url.origin;
}

/** A new config with `patch` applied — the input is never mutated. */
export function withConfig(config: DesktopConfig, patch: Partial<DesktopConfig>): DesktopConfig {
  return { ...config, ...patch };
}
