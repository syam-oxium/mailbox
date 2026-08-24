/**
 * The contract between the renderer (via the preload bridge) and the main process.
 *
 * Channel names are constants rather than string literals at the call sites so a typo becomes a
 * compile error instead of a silently dead listener, and so the whole surface the renderer can
 * reach is visible in one file — which is what makes it reviewable.
 */

import type { DesktopConfig } from './config';

/** Renderer → main, fire-and-forget. */
export const CHANNEL = {
  /** Report the current unread mail count for the dock/taskbar badge. */
  setUnreadCount: 'threadbox:set-unread-count',
  /** Ask the shell to open a URL in the user's default browser. */
  openExternal: 'threadbox:open-external',
} as const;

/** Renderer → main, request/response. */
export const INVOKE = {
  getConfig: 'threadbox:get-config',
  setServerUrl: 'threadbox:set-server-url',
  updateConfig: 'threadbox:update-config',
  getAppInfo: 'threadbox:get-app-info',
  checkForUpdates: 'threadbox:check-for-updates',
  pickScreenShareSource: 'threadbox:pick-screen-share-source',
  reload: 'threadbox:reload',
} as const;

/**
 * Channels used ONLY by the screen-share picker window. Deliberately not part of the web app's
 * bridge: the source list leaks the title of every open window on the machine.
 */
export const PICKER = {
  sources: 'threadbox:picker-sources',
  ready: 'threadbox:picker-ready',
  choose: 'threadbox:picker-choose',
} as const;

/** Main → renderer. */
export const EVENT = {
  /** The shell's config changed (settings window, menu toggle). */
  configChanged: 'threadbox:config-changed',
  /** Update lifecycle, so a settings surface can show download progress. */
  updateStatus: 'threadbox:update-status',
} as const;

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  chrome: string;
  platform: NodeJS.Platform;
  arch: string;
}

export type UpdateStatus =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available'; version: string }
  | { state: 'downloading'; percent: number }
  | { state: 'ready'; version: string }
  | { state: 'none' }
  | { state: 'error'; message: string };

/** A shareable screen or window offered to the user when the web app calls `getDisplayMedia`. */
export interface ScreenShareSource {
  id: string;
  name: string;
  /** Data-URL thumbnail, so the picker needs no extra IPC round trip. */
  thumbnail: string;
  kind: 'screen' | 'window';
}

/** The API surface `preload` exposes on `window.threadbox`. */
export interface ThreadboxBridge {
  readonly isDesktop: true;
  getAppInfo: () => Promise<AppInfo>;
  getConfig: () => Promise<DesktopConfig>;
  updateConfig: (patch: Partial<DesktopConfig>) => Promise<DesktopConfig>;
  setServerUrl: (url: string) => Promise<{ ok: boolean; error?: string }>;
  setUnreadCount: (count: number) => void;
  openExternal: (url: string) => void;
  reload: () => Promise<void>;
  checkForUpdates: () => Promise<UpdateStatus>;
  onUpdateStatus: (listener: (status: UpdateStatus) => void) => () => void;
}
