import { contextBridge, ipcRenderer } from 'electron';
import { PICKER, type ScreenShareSource } from '../shared/ipc';

/**
 * Bridge for the screen-share picker window only.
 *
 * Separate from the main preload because the picker needs two channels the web app must never have:
 * the source list (which leaks the titles of every open window on the machine) and the choice that
 * starts a capture.
 */

contextBridge.exposeInMainWorld('screenPicker', {
  /** Tell the main process the page is mounted and ready to receive the source list. */
  ready: (): void => {
    ipcRenderer.send(PICKER.ready);
  },
  onSources: (listener: (sources: ScreenShareSource[]) => void): void => {
    ipcRenderer.on(PICKER.sources, (_event, sources: ScreenShareSource[]) => listener(sources));
  },
  /** Pass the chosen source id back, or null when the user cancelled. */
  choose: (id: string | null): void => {
    ipcRenderer.send(PICKER.choose, id);
  },
});
