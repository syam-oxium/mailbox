import { Menu, nativeImage, Tray } from 'electron';
import path from 'node:path';
import { APP_NAME } from '../../shared/branding';
import { composeRoute, DEFAULT_ROUTE } from '../../shared/deep-links';

/**
 * The tray / menu-bar item.
 *
 * Its real job is discoverability: once "keep running in the background" is on, a closed window
 * leaves no evidence the app is still there, and a user who cannot find it force-quits and then
 * wonders why notifications stopped. The tray is that evidence, plus a two-click path back in.
 *
 * macOS uses a template image so the icon inverts correctly with the menu-bar appearance; Windows
 * uses the coloured mark.
 */

export interface TrayActions {
  show: () => void;
  navigate: (route: string) => void;
  quit: () => void;
}

let tray: Tray | null = null;

function trayIcon(resourcesDir: string): Electron.NativeImage {
  const file =
    process.platform === 'darwin'
      ? path.join(resourcesDir, 'trayTemplate.png')
      : path.join(resourcesDir, 'tray.png');
  const image = nativeImage.createFromPath(file);
  if (process.platform === 'darwin') image.setTemplateImage(true);
  return image;
}

/** Create the tray item, replacing any existing one. */
export function installTray(resourcesDir: string, actions: TrayActions): Tray | null {
  destroyTray();
  const icon = trayIcon(resourcesDir);
  // A missing icon file yields an empty image, and an empty tray icon is an invisible click target;
  // better to have no tray than a phantom one.
  if (icon.isEmpty()) return null;

  tray = new Tray(icon);
  tray.setToolTip(APP_NAME);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Open ${APP_NAME}`, click: actions.show },
      { label: 'New Message', click: () => actions.navigate(composeRoute({})) },
      { label: 'Inbox', click: () => actions.navigate(DEFAULT_ROUTE) },
      { type: 'separator' },
      { label: 'Quit', click: actions.quit },
    ]),
  );
  // Windows/Linux convention: a left click opens the app. On macOS a click opens the menu, which
  // `setContextMenu` already handles.
  if (process.platform !== 'darwin') tray.on('click', actions.show);
  return tray;
}

export function destroyTray(): void {
  tray?.destroy();
  tray = null;
}
