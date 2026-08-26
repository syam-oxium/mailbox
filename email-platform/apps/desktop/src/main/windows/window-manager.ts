import { BrowserWindow } from 'electron';
import path from 'node:path';
import { APP_NAME } from '../../shared/branding';
import { MIN_WINDOW_SIZE } from '../../shared/config';
import { DEFAULT_ROUTE, resolveInApp } from '../../shared/deep-links';
import { applyNavigationGuards } from '../security/harden';
import type { ConfigStore } from '../config/config-store';
import { captureBounds, currentDisplays, usableBounds } from './window-state';

/**
 * The main window: creation, geometry persistence, and the load/failure cycle.
 *
 * There is exactly one main window. A second one would mean a second copy of an SSE-backed mail
 * session and a second set of notifications for the same event, so "new window" is deliberately not
 * offered — the menu opens routes in the existing window instead.
 */

/** How long to wait before retrying automatically after the server could not be reached. */
const RETRY_DELAY_MS = 5_000;

export interface MainWindowDeps {
  config: ConfigStore;
  preloadPath: string;
  /** Absolute path to the bundled offline/error page. */
  errorPagePath: string;
  /** Called once the window has a URL loaded, so the caller can flush a pending deep link. */
  onReady?: (window: BrowserWindow) => void;
}

export class WindowManager {
  #window: BrowserWindow | null = null;
  #persistTimer: NodeJS.Timeout | null = null;
  #retryTimer: NodeJS.Timeout | null = null;
  /** Set while the app is quitting, so `close` stops meaning "hide to background". */
  #quitting = false;

  constructor(private readonly deps: MainWindowDeps) {}

  get window(): BrowserWindow | null {
    return this.#window && !this.#window.isDestroyed() ? this.#window : null;
  }

  /** Mark the app as quitting so the next close actually closes. */
  beginQuit(): void {
    this.#quitting = true;
    this.#persistNow();
  }

  /** Create the window if needed, then focus it. */
  show(): BrowserWindow {
    const existing = this.window;
    if (existing) {
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      return existing;
    }
    return this.#create();
  }

  /**
   * Point the (possibly not yet created) window at an in-app route.
   *
   * Always a full load rather than an IPC message the page turns into a client-side push: the
   * target may be the login screen, an error page, or a build of the web app that predates the
   * desktop client, and a plain URL load works in every one of those cases. The composer prefill
   * travels in the query string, which the mail shell reads on mount.
   */
  navigate(route: string): void {
    const window = this.show();
    void window.loadURL(resolveInApp(this.deps.config.current.serverUrl, route));
  }

  /** Reload the current server URL, discarding an error page. */
  reload(): void {
    const window = this.window;
    if (!window) {
      this.show();
      return;
    }
    void window.loadURL(resolveInApp(this.deps.config.current.serverUrl, DEFAULT_ROUTE));
  }

  #create(): BrowserWindow {
    const { config, preloadPath } = this.deps;
    const bounds = usableBounds(config.current.bounds, currentDisplays());

    const window = new BrowserWindow({
      ...(bounds.x !== undefined ? { x: bounds.x } : {}),
      ...(bounds.y !== undefined ? { y: bounds.y } : {}),
      width: bounds.width,
      height: bounds.height,
      minWidth: MIN_WINDOW_SIZE.width,
      minHeight: MIN_WINDOW_SIZE.height,
      title: APP_NAME,
      // Painted before the page loads so launch does not flash white on a dark desktop; matches the
      // web app's dark background token.
      backgroundColor: '#1a1814',
      // Hidden until first paint — a visible-but-empty window reads as a hang.
      show: false,
      autoHideMenuBar: process.platform !== 'darwin',
      // macOS: keep the traffic lights but drop the title bar so the web app's own top bar is the
      // only header. Windows keeps the native frame, which is what users there expect.
      //
      // The lights are drawn by the OS ON TOP of the page, so the web app reserves a strip for them
      // (`--tbx-titlebar`, 36px, in globals.css). `y` centres the 12px buttons in that strip; keep
      // the two in step or the lights land on the app rail's first icon and the account switcher.
      ...(process.platform === 'darwin'
        ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 16, y: 12 } }
        : {}),
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        // The renderer loads a remote page, so it keeps the Chromium sandbox. This is only possible
        // because the preload is bundled (tools/bundle-preload.mjs) — a sandboxed preload may not
        // require a relative module, and would silently expose no bridge at all.
        sandbox: true,
        webviewTag: false,
        spellcheck: true,
      },
    });

    this.#window = window;
    if (bounds.maximized) window.maximize();

    applyNavigationGuards(window, () => this.deps.config.current.serverUrl);
    this.#wireLifecycle(window);

    void window.loadURL(resolveInApp(config.current.serverUrl, DEFAULT_ROUTE));
    return window;
  }

  #wireLifecycle(window: BrowserWindow): void {
    window.once('ready-to-show', () => {
      window.show();
      this.deps.onReady?.(window);
    });

    // Listed one by one: Electron's overloads type each event name separately, so a loop over a
    // union does not narrow.
    window.on('resize', () => this.#persistSoon());
    window.on('move', () => this.#persistSoon());
    window.on('maximize', () => this.#persistSoon());
    window.on('unmaximize', () => this.#persistSoon());

    window.on('close', (event) => {
      // On macOS, and wherever the user asked to keep running in the background, closing the window
      // hides it instead of quitting — that is what keeps notifications arriving.
      const keepRunning = this.deps.config.current.runInBackground || process.platform === 'darwin';
      if (!this.#quitting && keepRunning) {
        event.preventDefault();
        this.#persistNow();
        window.hide();
        return;
      }
      this.#persistNow();
    });

    window.on('closed', () => {
      this.#window = null;
    });

    window.webContents.on(
      'did-fail-load',
      (_event, errorCode, errorDescription, failedUrl, isMainFrame) => {
        // -3 is ERR_ABORTED, which Chromium reports for an ordinary in-app navigation that superseded
        // another. Showing an error page for that would break every fast click.
        if (!isMainFrame || errorCode === -3) return;
        void this.#showErrorPage(window, errorDescription, failedUrl);
      },
    );

    // A crashed or OOM-killed renderer leaves a blank window; reload rather than stranding the user.
    window.webContents.on('render-process-gone', () => {
      if (!this.#quitting) this.reload();
    });
  }

  async #showErrorPage(window: BrowserWindow, reason: string, failedUrl: string): Promise<void> {
    const params = new URLSearchParams({
      reason,
      url: failedUrl,
      server: this.deps.config.current.serverUrl,
    });
    await window.loadFile(this.deps.errorPagePath, { search: params.toString() });

    if (this.#retryTimer) clearTimeout(this.#retryTimer);
    this.#retryTimer = setTimeout(() => {
      if (!this.#quitting && this.window) this.reload();
    }, RETRY_DELAY_MS);
  }

  /** Debounced: a drag fires hundreds of `move` events and each one must not hit the disk. */
  #persistSoon(): void {
    if (this.#persistTimer) clearTimeout(this.#persistTimer);
    this.#persistTimer = setTimeout(() => this.#persistNow(), 500);
  }

  #persistNow(): void {
    if (this.#persistTimer) {
      clearTimeout(this.#persistTimer);
      this.#persistTimer = null;
    }
    const window = this.window;
    if (!window) return;
    this.deps.config.update({ bounds: captureBounds(window) });
  }
}

/** Open a path relative to the app bundle — used for the local error page and the picker. */
export function bundledPage(...segments: string[]): string {
  return path.join(__dirname, ...segments);
}
