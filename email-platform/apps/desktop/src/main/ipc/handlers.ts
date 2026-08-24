import { app, ipcMain, type BrowserWindow } from 'electron';
import { APP_NAME } from '../../shared/branding';
import { normalizeServerUrl, type DesktopConfig } from '../../shared/config';
import { CHANNEL, EVENT, INVOKE, type AppInfo, type UpdateStatus } from '../../shared/ipc';
import type { ConfigStore } from '../config/config-store';
import { probeServer } from '../config/server-probe';
import { setUnreadBadge } from '../notifications/badge';
import { openExternal } from '../security/harden';
import { checkNow } from '../updates/updater';

/**
 * Everything the renderer is allowed to ask the main process to do.
 *
 * Each handler treats its arguments as hostile. The renderer runs a remote web app; even though it
 * is our own, an XSS in a rendered email would speak through exactly this channel, so a URL is
 * re-parsed here rather than trusted, and a count is clamped rather than passed through.
 */

export interface IpcDeps {
  config: ConfigStore;
  getWindow: () => BrowserWindow | null;
  reload: () => void;
  onServerChanged: (serverUrl: string) => void;
}

function appInfo(): AppInfo {
  return {
    name: APP_NAME,
    version: app.getVersion(),
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    platform: process.platform,
    arch: process.arch,
  };
}

export function registerIpcHandlers(deps: IpcDeps): void {
  const { config, getWindow } = deps;

  ipcMain.on(CHANNEL.setUnreadCount, (_event, count: unknown) => {
    void setUnreadBadge(getWindow(), count, config.current.showBadge);
  });

  ipcMain.on(CHANNEL.openExternal, (_event, url: unknown) => {
    if (typeof url === 'string') void openExternal(url);
  });

  ipcMain.handle(INVOKE.getAppInfo, (): AppInfo => appInfo());

  ipcMain.handle(INVOKE.getConfig, (): DesktopConfig => config.current);

  ipcMain.handle(INVOKE.updateConfig, (_event, patch: unknown): DesktopConfig => {
    if (typeof patch !== 'object' || patch === null) return config.current;
    // Only the toggles are renderer-settable. `serverUrl` and `bounds` have their own paths so a
    // page cannot silently repoint the shell at another host or move the window.
    const source = patch as Partial<DesktopConfig>;
    const allowed: Partial<DesktopConfig> = {};
    for (const key of [
      'runInBackground',
      'launchAtLogin',
      'showBadge',
      'askWhereToSaveDownloads',
      'autoUpdate',
    ] as const) {
      if (typeof source[key] === 'boolean') allowed[key] = source[key];
    }
    const next = config.update(allowed);
    // Turning the badge OFF has to clear what is already on the dock; turning it back on needs no
    // action here, because the next count the page reports will paint it.
    if (allowed.showBadge === false) void setUnreadBadge(getWindow(), 0, false);
    if (typeof allowed.launchAtLogin === 'boolean') {
      app.setLoginItemSettings({ openAtLogin: allowed.launchAtLogin, openAsHidden: true });
    }
    return next;
  });

  ipcMain.handle(
    INVOKE.setServerUrl,
    async (_event, url: unknown): Promise<{ ok: boolean; error?: string }> => {
      if (typeof url !== 'string') return { ok: false, error: 'A server address is required.' };
      const normalized = normalizeServerUrl(url);
      if (!normalized) return { ok: false, error: 'That is not a valid https address.' };
      if (!(await probeServer(normalized))) {
        return { ok: false, error: `${normalized} did not respond.` };
      }
      config.update({ serverUrl: normalized });
      deps.onServerChanged(normalized);
      return { ok: true };
    },
  );

  ipcMain.handle(INVOKE.reload, () => deps.reload());

  ipcMain.handle(INVOKE.checkForUpdates, (): Promise<UpdateStatus> => checkNow());
}

/** Push a status update to the window, if one exists. */
export function emitUpdateStatus(window: BrowserWindow | null, status: UpdateStatus): void {
  if (window && !window.isDestroyed()) window.webContents.send(EVENT.updateStatus, status);
}

/** Push the current config to the window so an open settings surface stays in sync. */
export function emitConfigChanged(window: BrowserWindow | null, config: DesktopConfig): void {
  if (window && !window.isDestroyed()) window.webContents.send(EVENT.configChanged, config);
}
