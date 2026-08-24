import { BrowserWindow, ipcMain } from 'electron';
import { PICKER, type ScreenShareSource } from '../../shared/ipc';

/**
 * The modal that asks which screen or window to share.
 *
 * Modal to the main window, and torn down on every outcome — including the user closing it with the
 * red button, which must resolve the promise as a cancel rather than leaving the huddle's
 * `getDisplayMedia` hanging forever.
 */

export interface PickerPaths {
  /** Absolute path to `screen-picker.html`. */
  page: string;
  /** Absolute path to the picker's compiled preload. */
  preload: string;
}

/** Show the picker and resolve with the chosen source id, or null on cancel. */
export function pickScreenShareSource(
  parent: BrowserWindow | null,
  paths: PickerPaths,
  sources: ScreenShareSource[],
): Promise<string | null> {
  return new Promise((resolve) => {
    const window = new BrowserWindow({
      width: 720,
      height: 560,
      resizable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      title: 'Choose what to share',
      ...(parent ? { parent, modal: process.platform !== 'darwin' } : {}),
      show: false,
      webPreferences: {
        preload: paths.preload,
        contextIsolation: true,
        nodeIntegration: false,
        // Sandboxed like the main window: this page renders window TITLES, which any application on
        // the machine can set, so it is treated as displaying untrusted text.
        sandbox: true,
      },
    });

    let settled = false;
    // Declared before `finish` so it can be a const the cleanup path clears. A picker that never
    // paints (a broken bundle, a missing file) must not wedge the call: the huddle's
    // getDisplayMedia promise would stay pending and the "present" button stay stuck.
    const abandonTimer = setTimeout(() => finish(null), 120_000);

    const finish = (id: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(abandonTimer);
      ipcMain.removeListener(PICKER.ready, onReady);
      ipcMain.removeListener(PICKER.choose, onChoose);
      if (!window.isDestroyed()) window.close();
      resolve(id);
    };

    // Both listeners filter on the sender: another window (including the web app) must not be able
    // to start a capture by posting on this channel.
    const onReady = (event: Electron.IpcMainEvent) => {
      if (event.sender !== window.webContents) return;
      event.sender.send(PICKER.sources, sources);
    };
    const onChoose = (event: Electron.IpcMainEvent, id: unknown) => {
      if (event.sender !== window.webContents) return;
      finish(typeof id === 'string' ? id : null);
    };

    ipcMain.on(PICKER.ready, onReady);
    ipcMain.on(PICKER.choose, onChoose);

    window.once('ready-to-show', () => window.show());
    // Closing the window by any other route (title bar, Cmd+W, parent quitting) is a cancel.
    window.on('closed', () => finish(null));

    void window.loadFile(paths.page).catch(() => finish(null));
  });
}
