import { BrowserWindow, desktopCapturer, session as electronSession, type Session } from 'electron';
import type { ScreenShareSource } from '../../shared/ipc';

/**
 * Screen sharing for huddles.
 *
 * In a browser, `getDisplayMedia` shows Chromium's own surface picker. In Electron that picker does
 * not exist — the app has to enumerate sources itself and answer the request. Without this handler
 * the huddle "present" button appears to work and then hands the call a dead track, which is the
 * kind of failure that only shows up in front of an audience.
 *
 * The picker UI is a small always-on-top window rendered from `renderer/screen-picker.html`; this
 * module owns enumeration and the request/response plumbing.
 */

const THUMBNAIL_SIZE = { width: 320, height: 200 };

/** Enumerate shareable screens and windows, newest thumbnails included. */
export async function listSources(): Promise<ScreenShareSource[]> {
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: THUMBNAIL_SIZE,
    fetchWindowIcons: false,
  });
  return sources.map((source) => ({
    id: source.id,
    name: source.name,
    thumbnail: source.thumbnail.isEmpty() ? '' : source.thumbnail.toDataURL(),
    kind: source.id.startsWith('screen:') ? 'screen' : 'window',
  }));
}

/** Resolves with the chosen source id, or null when the user cancels. */
export type SourceChooser = (sources: ScreenShareSource[]) => Promise<string | null>;

/**
 * Answer `getDisplayMedia` calls from the web app.
 *
 * Audio is requested alongside video where the platform supports loopback capture (Windows), and
 * omitted on macOS where Chromium cannot capture system audio without a kernel extension — asking
 * for it there fails the whole request rather than degrading to video-only.
 */
export function applyDisplayMediaHandler(session: Session, chooseSource: SourceChooser): void {
  session.setDisplayMediaRequestHandler(
    (_request, callback) => {
      void (async () => {
        try {
          const sources = await desktopCapturer.getSources({
            types: ['screen', 'window'],
            thumbnailSize: THUMBNAIL_SIZE,
          });
          if (sources.length === 0) {
            callback({});
            return;
          }
          const chosen = await chooseSource(
            sources.map((source) => ({
              id: source.id,
              name: source.name,
              thumbnail: source.thumbnail.isEmpty() ? '' : source.thumbnail.toDataURL(),
              kind: source.id.startsWith('screen:') ? 'screen' : 'window',
            })),
          );
          const match = sources.find((source) => source.id === chosen);
          if (!match) {
            // An empty response is how Electron signals "the user cancelled"; the web app's
            // getDisplayMedia promise then rejects with NotAllowedError, which it already handles.
            callback({});
            return;
          }
          callback(
            process.platform === 'win32' ? { video: match, audio: 'loopback' } : { video: match },
          );
        } catch (error) {
          console.error('[threadbox] screen share failed:', error);
          callback({});
        }
      })();
    },
    // Chromium's own picker is not available in Electron; we always supply our own.
    { useSystemPicker: false },
  );
}

/** The default session, resolved lazily so importing this module does not touch Electron state. */
export function defaultSession(): Session {
  return electronSession.defaultSession;
}

/** Whether any window is available to parent the picker onto. */
export function focusedOrFirstWindow(): BrowserWindow | null {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null;
}
