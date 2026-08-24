import { app, Menu, type MenuItemConstructorOptions } from 'electron';
import { APP_NAME } from '../../shared/branding';
import { composeRoute, DEFAULT_ROUTE } from '../../shared/deep-links';

/**
 * The application menu.
 *
 * Beyond the standard roles (which give the user working copy/paste, zoom and window management for
 * free), the menu is the only place a desktop user can reach things the web app has no UI for:
 * switching server, checking for updates, and the shell's own preferences. It also surfaces the web
 * app's existing keyboard shortcuts as real menu accelerators, so they are discoverable rather than
 * folklore.
 */

export interface MenuActions {
  navigate: (route: string) => void;
  reload: () => void;
  openSettings: () => void;
  checkForUpdates: () => void;
  toggleBadge: () => void;
  toggleRunInBackground: () => void;
  quit: () => void;
}

export interface MenuState {
  showBadge: boolean;
  runInBackground: boolean;
  serverUrl: string;
}

/** Routes offered under "Go" — mirrors the web app's module rail. */
const MODULES: { label: string; route: string; accelerator?: string }[] = [
  { label: 'Mail', route: DEFAULT_ROUTE, accelerator: 'CmdOrCtrl+1' },
  { label: 'Chats', route: '/mail/chats', accelerator: 'CmdOrCtrl+2' },
  { label: 'Calendar', route: '/mail/calendar', accelerator: 'CmdOrCtrl+3' },
  { label: 'Tasks', route: '/mail/tasks', accelerator: 'CmdOrCtrl+4' },
  { label: 'Drive', route: '/mail/drive', accelerator: 'CmdOrCtrl+5' },
  { label: 'Documents', route: '/mail/documents', accelerator: 'CmdOrCtrl+6' },
  { label: 'Contacts', route: '/mail/contacts', accelerator: 'CmdOrCtrl+7' },
  { label: 'Meet', route: '/mail/meet', accelerator: 'CmdOrCtrl+8' },
];

export function buildMenuTemplate(
  actions: MenuActions,
  state: MenuState,
): MenuItemConstructorOptions[] {
  const isMac = process.platform === 'darwin';

  const appMenu: MenuItemConstructorOptions[] = isMac
    ? [
        {
          label: APP_NAME,
          submenu: [
            { role: 'about' },
            { label: 'Check for Updates…', click: actions.checkForUpdates },
            { type: 'separator' },
            { label: 'Preferences…', accelerator: 'Cmd+,', click: actions.openSettings },
            { type: 'separator' },
            { role: 'services' },
            { type: 'separator' },
            { role: 'hide' },
            { role: 'hideOthers' },
            { role: 'unhide' },
            { type: 'separator' },
            { label: `Quit ${APP_NAME}`, accelerator: 'Cmd+Q', click: actions.quit },
          ],
        },
      ]
    : [];

  const fileMenu: MenuItemConstructorOptions = {
    label: '&File',
    submenu: [
      {
        label: 'New Message',
        accelerator: 'CmdOrCtrl+N',
        click: () => actions.navigate(composeRoute({})),
      },
      { type: 'separator' },
      { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: actions.reload },
      ...(isMac
        ? [{ role: 'close' } as MenuItemConstructorOptions]
        : [
            { label: 'Settings…', accelerator: 'Ctrl+,', click: actions.openSettings },
            { label: 'Check for Updates…', click: actions.checkForUpdates },
            { type: 'separator' } as MenuItemConstructorOptions,
            { label: 'Quit', accelerator: 'Alt+F4', click: actions.quit },
          ]),
    ],
  };

  const editMenu: MenuItemConstructorOptions = {
    label: '&Edit',
    submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'pasteAndMatchStyle' },
      { role: 'delete' },
      { role: 'selectAll' },
    ],
  };

  const goMenu: MenuItemConstructorOptions = {
    label: '&Go',
    submenu: MODULES.map((module) => ({
      label: module.label,
      ...(module.accelerator ? { accelerator: module.accelerator } : {}),
      click: () => actions.navigate(module.route),
    })),
  };

  const viewMenu: MenuItemConstructorOptions = {
    label: '&View',
    submenu: [
      { role: 'resetZoom' },
      { role: 'zoomIn' },
      { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' },
      { type: 'separator' },
      {
        label: 'Show Unread Badge',
        type: 'checkbox',
        checked: state.showBadge,
        click: actions.toggleBadge,
      },
      {
        label: 'Keep Running in the Background',
        type: 'checkbox',
        checked: state.runInBackground,
        click: actions.toggleRunInBackground,
      },
      { type: 'separator' },
      { role: 'toggleDevTools' },
    ],
  };

  const windowMenu: MenuItemConstructorOptions = {
    label: '&Window',
    submenu: isMac
      ? [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
      : [{ role: 'minimize' }, { role: 'zoom' }],
  };

  const helpMenu: MenuItemConstructorOptions = {
    label: '&Help',
    submenu: [
      { label: `Connected to ${state.serverUrl}`, enabled: false },
      { label: 'Change Server…', click: actions.openSettings },
      { type: 'separator' },
      { label: `${APP_NAME} ${app.getVersion()}`, enabled: false },
    ],
  };

  return [...appMenu, fileMenu, editMenu, goMenu, viewMenu, windowMenu, helpMenu];
}

/** Build and install the menu. Call again after a state change to refresh the checkboxes. */
export function installApplicationMenu(actions: MenuActions, state: MenuState): void {
  Menu.setApplicationMenu(Menu.buildFromTemplate(buildMenuTemplate(actions, state)));
}
