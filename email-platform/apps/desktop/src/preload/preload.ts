import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopConfig } from '../shared/config';
import {
  CHANNEL,
  EVENT,
  INVOKE,
  type AppInfo,
  type ThreadboxBridge,
  type UpdateStatus,
} from '../shared/ipc';

/**
 * The one and only bridge between the web app and the desktop shell.
 *
 * Context isolation is on, so the page cannot reach Node or Electron directly — it gets exactly the
 * functions listed here, on `window.threadbox`. Keeping the surface this small is the point: every
 * function added here is reachable from any script the page loads, including a rendered email.
 *
 * The web app treats the bridge as OPTIONAL (`window.threadbox?.…`), so the same code runs
 * unchanged in a normal browser tab.
 */

const bridge: ThreadboxBridge = {
  isDesktop: true,

  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke(INVOKE.getAppInfo),

  getConfig: (): Promise<DesktopConfig> => ipcRenderer.invoke(INVOKE.getConfig),

  updateConfig: (patch: Partial<DesktopConfig>): Promise<DesktopConfig> =>
    ipcRenderer.invoke(INVOKE.updateConfig, patch),

  setServerUrl: (url: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke(INVOKE.setServerUrl, url),

  setUnreadCount: (count: number): void => {
    ipcRenderer.send(CHANNEL.setUnreadCount, count);
  },

  openExternal: (url: string): void => {
    ipcRenderer.send(CHANNEL.openExternal, url);
  },

  reload: (): Promise<void> => ipcRenderer.invoke(INVOKE.reload),

  checkForUpdates: (): Promise<UpdateStatus> => ipcRenderer.invoke(INVOKE.checkForUpdates),

  onUpdateStatus: (listener: (status: UpdateStatus) => void): (() => void) => {
    // The IpcRendererEvent is deliberately not forwarded: it carries `sender`, which would hand the
    // page a way to send on arbitrary channels.
    const wrapped = (_event: unknown, status: UpdateStatus) => listener(status);
    ipcRenderer.on(EVENT.updateStatus, wrapped);
    return () => ipcRenderer.removeListener(EVENT.updateStatus, wrapped);
  },
};

contextBridge.exposeInMainWorld('threadbox', bridge);
