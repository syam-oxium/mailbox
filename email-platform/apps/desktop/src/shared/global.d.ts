import type { ThreadboxBridge } from './ipc';

/**
 * The desktop bridge as the web app sees it. Declared optional on purpose — the same code runs in a
 * browser tab, where `window.threadbox` is simply absent.
 */
declare global {
  interface Window {
    threadbox?: ThreadboxBridge;
  }
}

export {};
