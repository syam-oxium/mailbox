import { shell, type BrowserWindow, type Session, type WebContents } from 'electron';
import { decideNavigation, isSafeExternalUrl } from '../../shared/navigation-policy';

/**
 * The shell's security posture, applied to every web contents the app creates.
 *
 * A desktop wrapper is only as safe as its navigation rules: the loaded page holds a live mail
 * session and (in a huddle) camera and microphone access. So we deny by default and allow the one
 * origin the user configured, sending everything else to the OS browser. This is applied per window
 * AND per session, because a webview or popup created later would otherwise start unguarded.
 */

/** Constrain where a window may navigate and what it may open. */
export function applyNavigationGuards(
  window: BrowserWindow,
  getServerOrigin: () => string,
  options: { allowFileUrls?: boolean } = {},
): void {
  const contents = window.webContents;

  contents.on('will-navigate', (event, url) => {
    const decision = decideNavigation(url, getServerOrigin(), options);
    if (decision === 'allow-in-app') return;
    event.preventDefault();
    if (decision === 'open-externally') void openExternal(url);
  });

  // A target=_blank link, `window.open`, or a form with a target: never open a second Electron
  // window (it would inherit the preload bridge); hand http(s) links to the browser instead.
  contents.setWindowOpenHandler(({ url }) => {
    const decision = decideNavigation(url, getServerOrigin(), options);
    if (decision === 'open-externally') void openExternal(url);
    return { action: 'deny' };
  });

  // Defence in depth: a compromised renderer cannot attach a preload script or spawn a webview.
  contents.on('will-attach-webview', (event) => event.preventDefault());
}

/** Open a URL with the OS default handler, re-checking the scheme at the point of no return. */
export async function openExternal(url: string): Promise<void> {
  if (!isSafeExternalUrl(url)) return;
  try {
    await shell.openExternal(url);
  } catch (error) {
    console.error('[threadbox] could not open external URL:', error);
  }
}

/**
 * Block the renderer from asking Chromium to load a preload script or enable Node integration on a
 * child contents. Electron already defaults these off; pinning them means a future option change
 * cannot silently widen the surface.
 */
export function hardenWebPreferences(contents: WebContents): void {
  contents.on('will-attach-webview', (event, webPreferences) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    event.preventDefault();
  });
}

/**
 * Refuse to trust a bad TLS certificate. Electron's default is already to refuse, but the handler is
 * registered explicitly so nobody "fixes" a staging certificate warning by allowing all of them.
 */
export function enforceCertificateValidation(session: Session): void {
  session.setCertificateVerifyProc((_request, callback) => {
    // -3 means "use Chromium's own verification result". Passing 0 here would trust ANY
    // certificate, including a self-signed one served by a man in the middle — never do that,
    // not even behind a hostname check.
    callback(-3);
  });
}
