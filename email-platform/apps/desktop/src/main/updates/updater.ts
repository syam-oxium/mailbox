import { app, dialog } from 'electron';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { UpdateStatus } from '../../shared/ipc';
import { APP_NAME } from '../../shared/branding';

/**
 * Background updates.
 *
 * `electron-updater` is loaded LAZILY and behind a try/catch. That is deliberate: an unsigned local
 * build, or one published without a release feed, has no update metadata to fetch, and a hard
 * import would make the whole main process fail to start over a feature the user did not ask for.
 * Here, a missing or misconfigured updater degrades to "no updates available".
 *
 * Nothing installs itself silently — the user is asked before the app restarts, because restarting
 * mid-call or mid-compose is worse than running yesterday's build for another hour.
 */

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Whether this package was built with a release feed (`app-update.yml` next to the resources). */
function hasUpdateFeed(): boolean {
  try {
    return existsSync(path.join(process.resourcesPath, 'app-update.yml'));
  } catch {
    return false;
  }
}

type StatusListener = (status: UpdateStatus) => void;

export interface UpdaterDeps {
  /** Whether the user has updates enabled. Re-read on every check. */
  isEnabled: () => boolean;
  onStatus: StatusListener;
}

interface AutoUpdaterLike {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  logger: unknown;
  checkForUpdates: () => Promise<unknown>;
  downloadUpdate: () => Promise<unknown>;
  quitAndInstall: (isSilent?: boolean, isForceRunAfter?: boolean) => void;
  on: (event: string, listener: (...args: never[]) => void) => void;
}

let updater: AutoUpdaterLike | null = null;
let timer: NodeJS.Timeout | null = null;
let lastStatus: UpdateStatus = { state: 'idle' };

async function loadUpdater(): Promise<AutoUpdaterLike | null> {
  if (updater) return updater;
  try {
    const module = (await import('electron-updater')) as unknown as {
      autoUpdater?: AutoUpdaterLike;
      default?: { autoUpdater?: AutoUpdaterLike };
    };
    // The package is CJS; depending on the interop path the export lands on `default`.
    updater = module.autoUpdater ?? module.default?.autoUpdater ?? null;
    return updater;
  } catch {
    return null;
  }
}

/** Start the update lifecycle. Safe to call when updates are unavailable. */
export async function initUpdates(deps: UpdaterDeps): Promise<void> {
  // A dev run has no packaged app to replace, and `checkForUpdates` throws loudly there.
  if (!app.isPackaged) return;
  // A build packaged without a publish feed has no `app-update.yml`, and every check would log an
  // ENOENT the user can do nothing about. Absent feed means updates are simply not offered.
  if (!hasUpdateFeed()) return;

  const auto = await loadUpdater();
  if (!auto) return;

  auto.autoDownload = true;
  auto.autoInstallOnAppQuit = false;
  // electron-updater logs a full HTTP dump whenever the feed 404s — which is the normal state for a
  // build whose download host is not serving a manifest yet. Failures still reach the user through
  // `onStatus`; they do not need to reach the console on every launch.
  auto.logger = null;

  const emit = (status: UpdateStatus) => {
    lastStatus = status;
    deps.onStatus(status);
  };

  auto.on('checking-for-update', () => emit({ state: 'checking' }));
  auto.on('update-not-available', () => emit({ state: 'none' }));
  auto.on('error', (error: never) =>
    emit({ state: 'error', message: (error as Error)?.message ?? 'Update check failed' }),
  );
  auto.on('update-available', (info: never) =>
    emit({ state: 'available', version: (info as { version?: string })?.version ?? '' }),
  );
  auto.on('download-progress', (progress: never) =>
    emit({ state: 'downloading', percent: (progress as { percent?: number })?.percent ?? 0 }),
  );
  auto.on('update-downloaded', (info: never) => {
    const version = (info as { version?: string })?.version ?? '';
    emit({ state: 'ready', version });
    void promptToInstall(auto, version);
  });

  const run = () => {
    if (!deps.isEnabled()) return;
    void auto
      .checkForUpdates()
      .catch(() => emit({ state: 'error', message: 'Update check failed' }));
  };

  run();
  timer = setInterval(run, CHECK_INTERVAL_MS);
}

async function promptToInstall(auto: AutoUpdaterLike, version: string): Promise<void> {
  const { response } = await dialog.showMessageBox({
    type: 'info',
    buttons: ['Restart Now', 'Later'],
    defaultId: 0,
    cancelId: 1,
    title: `Update ${APP_NAME}`,
    message: `${APP_NAME} ${version} is ready to install.`,
    detail: 'The app will restart. Any open message you have not sent is kept as a draft.',
  });
  if (response === 0) auto.quitAndInstall(false, true);
}

/** Run a check now (menu item / settings button) and report the resulting status. */
export async function checkNow(): Promise<UpdateStatus> {
  const auto = await loadUpdater();
  if (!auto || !app.isPackaged || !hasUpdateFeed()) return { state: 'none' };
  try {
    await auto.checkForUpdates();
  } catch (error) {
    return { state: 'error', message: (error as Error).message };
  }
  return lastStatus;
}

export function stopUpdates(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
