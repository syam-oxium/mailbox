import { app, BrowserWindow, dialog, shell, type Session } from 'electron';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { APP_NAME } from '../../shared/branding';

/**
 * Attachment downloads.
 *
 * In a browser the download bar tells the user something happened. There is no such bar here, so a
 * silently-saved attachment feels like a broken button. The shell therefore either asks where to
 * save (when the user opted into that) or saves to Downloads and, on completion, reveals the file
 * so there is visible feedback either way.
 *
 * Filename collisions get a ` (2)` suffix rather than overwriting: the web app serves attachments
 * with server-chosen names, and two mails can easily carry the same `invoice.pdf`.
 */

export interface DownloadOptions {
  /** Prompt for a location instead of saving straight to the Downloads folder. */
  ask: boolean;
}

/**
 * `report.pdf` → `report (2).pdf`, incrementing until the name is free.
 *
 * Takes an `exists` probe rather than touching the filesystem itself, which keeps the naming rule
 * unit-testable and lets the caller decide when the check happens.
 */
export function uniquePath(
  target: string,
  exists: (candidate: string) => boolean,
  limit = 999,
): string {
  if (!exists(target)) return target;
  const directory = path.dirname(target);
  const extension = path.extname(target);
  const stem = path.basename(target, extension);
  for (let index = 2; index <= limit; index += 1) {
    const candidate = path.join(directory, `${stem} (${index})${extension}`);
    if (!exists(candidate)) return candidate;
  }
  return target;
}

function safeExists(candidate: string): boolean {
  try {
    return existsSync(candidate);
  } catch {
    return false;
  }
}

/** Wire download handling onto a session. */
export function applyDownloadHandling(session: Session, getOptions: () => DownloadOptions): void {
  session.on('will-download', (_event, item, contents) => {
    if (!getOptions().ask) {
      const target = path.join(app.getPath('downloads'), item.getFilename());
      // `setSavePath` suppresses the OS save dialog entirely. The uniqueness check runs against the
      // real filesystem here, which is the only moment it can be accurate.
      item.setSavePath(uniquePath(target, safeExists));
    }

    item.once('done', (_doneEvent, state) => {
      if (state === 'completed') {
        // Reveal rather than open: an attachment is untrusted content and must not be executed by
        // the shell on the user's behalf.
        shell.showItemInFolder(item.getSavePath());
        return;
      }
      if (state === 'cancelled') return;

      const window = contents ? BrowserWindow.fromWebContents(contents) : null;
      const message = `${APP_NAME} could not finish downloading “${item.getFilename()}”.`;
      void (window
        ? dialog.showMessageBox(window, { type: 'warning', message })
        : dialog.showMessageBox({ type: 'warning', message }));
    });
  });
}
