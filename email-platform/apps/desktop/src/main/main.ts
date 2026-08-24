import { app, dialog, session } from 'electron';
import path from 'node:path';
import { APP_ID, APP_NAME, USER_AGENT_SUFFIX } from '../shared/branding';
import { normalizeServerUrl } from '../shared/config';
import { ConfigStore } from './config/config-store';
import { resolveInitialServer } from './config/server-probe';
import { installProtocolHandling, registerProtocols } from './deeplinks/protocol';
import { applyDownloadHandling } from './downloads/downloads';
import { emitConfigChanged, emitUpdateStatus, registerIpcHandlers } from './ipc/handlers';
import { applyDisplayMediaHandler } from './media/screen-share';
import { pickScreenShareSource } from './media/picker-window';
import { installApplicationMenu } from './menu/app-menu';
import { destroyTray, installTray } from './menu/tray';
import { disposeOverlayRenderer } from './notifications/overlay-icon';
import { enforceCertificateValidation } from './security/harden';
import { applyPermissionPolicy } from './security/permissions';
import { checkNow, initUpdates, stopUpdates } from './updates/updater';
import { WindowManager } from './windows/window-manager';

/**
 * Application entry point: bootstrap order, single-instance ownership, and lifecycle.
 *
 * The ordering here matters more than it looks. Session-level policy (permissions, downloads, TLS)
 * is installed BEFORE the first window loads a URL, because a policy applied afterwards leaves a
 * window of time in which the page is unguarded. The single-instance lock is taken before anything
 * else, so a second launch never gets far enough to touch the settings file the first one owns.
 */

/** Files that ship next to the compiled main bundle inside the app package. */
const ASSETS = {
  preload: path.join(__dirname, '../preload/preload.js'),
  pickerPreload: path.join(__dirname, '../preload/screen-picker-preload.js'),
  errorPage: path.join(__dirname, '../renderer/error.html'),
  pickerPage: path.join(__dirname, '../renderer/screen-picker.html'),
  resources: path.join(__dirname, '../../resources'),
};

/**
 * A second launch must not start a second app: two instances would each hold an SSE connection and
 * each raise a notification for the same mail. The loser forwards its argv (which carries any
 * mailto: link) to the winner and exits.
 */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void bootstrap();
}

async function bootstrap(): Promise<void> {
  // Windows shows notifications under the AppUserModelID; without this they are attributed to
  // "electron.app.Electron" and clicking one does not focus the app.
  app.setAppUserModelId(APP_ID);
  app.setName(APP_NAME);
  // Pin the data directory explicitly. `setName` alone does not move it in a `electron main.js` dev
  // run (the name is resolved before the script executes), so without this the settings, cookies and
  // session a developer tests against live somewhere different from a packaged install — which is
  // exactly the difference that hides bugs until release.
  app.setPath('userData', path.join(app.getPath('appData'), APP_NAME));

  registerProtocols();

  const config = new ConfigStore();

  const windows = new WindowManager({
    config,
    preloadPath: ASSETS.preload,
    errorPagePath: ASSETS.errorPage,
  });

  const flushPendingDeepLink = installProtocolHandling({
    onRoute: (route) => windows.navigate(route),
  });

  app.on('second-instance', () => windows.show());

  await app.whenReady();

  await applySessionPolicy(config, windows);
  await ensureServerResolved(config);

  registerIpcHandlers({
    config,
    getWindow: () => windows.window,
    reload: () => windows.reload(),
    onServerChanged: () => {
      refreshMenu(config, windows);
      windows.reload();
    },
  });

  refreshMenu(config, windows);
  installTray(ASSETS.resources, {
    show: () => windows.show(),
    navigate: (route) => windows.navigate(route),
    quit: () => quit(windows),
  });

  config.subscribe((next) => emitConfigChanged(windows.window, next));

  windows.show();
  flushPendingDeepLink();

  void initUpdates({
    isEnabled: () => config.current.autoUpdate,
    onStatus: (status) => emitUpdateStatus(windows.window, status),
  });

  // macOS: clicking the dock icon with no window open reopens it rather than doing nothing.
  app.on('activate', () => windows.show());

  app.on('window-all-closed', () => {
    // Everywhere except macOS, "keep running in the background" is what decides whether closing the
    // last window ends the process. On macOS the platform convention already answers that: no.
    if (process.platform !== 'darwin' && !config.current.runInBackground) quit(windows);
  });

  app.on('before-quit', () => {
    windows.beginQuit();
    stopUpdates();
    destroyTray();
    disposeOverlayRenderer();
  });
}

/** Session-wide policy, installed before any page loads. */
async function applySessionPolicy(config: ConfigStore, windows: WindowManager): Promise<void> {
  const defaultSession = session.defaultSession;
  const getServerOrigin = () => config.current.serverUrl;

  // Identify the shell to the web app without discarding the Chromium UA string that servers and
  // OAuth providers sniff.
  defaultSession.setUserAgent(
    `${defaultSession.getUserAgent()} ${USER_AGENT_SUFFIX}/${app.getVersion()}`,
  );

  applyPermissionPolicy(defaultSession, getServerOrigin);
  enforceCertificateValidation(defaultSession);
  applyDownloadHandling(defaultSession, () => ({
    ask: config.current.askWhereToSaveDownloads,
  }));
  applyDisplayMediaHandler(defaultSession, (sources) =>
    pickScreenShareSource(
      windows.window,
      { page: ASSETS.pickerPage, preload: ASSETS.pickerPreload },
      sources,
    ),
  );
}

/**
 * Decide which server this launch talks to.
 *
 * `THREADBOX_SERVER_URL` always wins — that is how a self-hosted or staging deployment is pointed
 * at without a rebuild. Otherwise a FRESH install probes the known deployments and keeps the first
 * that answers, while an existing install keeps whatever the user last connected to, even if it is
 * currently down: silently moving somebody to a different mail server is never the helpful choice.
 */
async function ensureServerResolved(config: ConfigStore): Promise<void> {
  const override = normalizeServerUrl(process.env.THREADBOX_SERVER_URL ?? '');
  if (override) {
    if (override !== config.current.serverUrl) config.update({ serverUrl: override });
    return;
  }
  if (!config.isFirstRun) return;
  config.update({ serverUrl: await resolveInitialServer() });
}

/** Menu-driven update check, with the result reported in a dialog rather than swallowed. */
async function checkForUpdatesInteractively(): Promise<void> {
  const status = await checkNow();
  const message =
    status.state === 'available'
      ? `${APP_NAME} ${status.version} is downloading. You will be asked before it installs.`
      : status.state === 'ready'
        ? `${APP_NAME} ${status.version} is ready to install.`
        : status.state === 'error'
          ? `Could not check for updates: ${status.message}`
          : `${APP_NAME} ${app.getVersion()} is up to date.`;
  await dialog.showMessageBox({ type: 'info', message, buttons: ['OK'] });
}

function refreshMenu(config: ConfigStore, windows: WindowManager): void {
  installApplicationMenu(
    {
      navigate: (route) => windows.navigate(route),
      reload: () => windows.reload(),
      openSettings: () => windows.navigate('/mail/settings'),
      checkForUpdates: () => void checkForUpdatesInteractively(),
      toggleBadge: () => {
        config.update({ showBadge: !config.current.showBadge });
        refreshMenu(config, windows);
      },
      toggleRunInBackground: () => {
        config.update({ runInBackground: !config.current.runInBackground });
        refreshMenu(config, windows);
      },
      quit: () => quit(windows),
    },
    {
      showBadge: config.current.showBadge,
      runInBackground: config.current.runInBackground,
      serverUrl: config.current.serverUrl,
    },
  );
}

function quit(windows: WindowManager): void {
  windows.beginQuit();
  app.quit();
}
