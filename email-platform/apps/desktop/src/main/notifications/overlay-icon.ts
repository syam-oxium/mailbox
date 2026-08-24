import { BrowserWindow, nativeImage, type NativeImage } from 'electron';

/**
 * Rendering the Windows taskbar overlay badge.
 *
 * `setOverlayIcon` needs a raster `NativeImage`, and `nativeImage` cannot rasterize SVG — so the
 * badge has to be drawn somewhere. Rather than adding a native canvas dependency (which drags a
 * per-architecture prebuild into an already cross-compiled installer) or shipping a hundred
 * pre-rendered PNGs, the app draws it with the Chromium instance it already has: one hidden,
 * chrome-less window whose only job is to hand back a data URL.
 *
 * Results are cached by label, so steady-state badge updates cost nothing.
 */

const CANVAS_SIZE = 32;
const cache = new Map<string, NativeImage>();
let renderer: BrowserWindow | null = null;

function drawScript(label: string): string {
  // Runs in an isolated about:blank context with no Node access. `label` is a badge string the app
  // produced itself ("7", "99+"), but it is still JSON-encoded rather than interpolated raw.
  return `(() => {
    const label = ${JSON.stringify(label)};
    const size = ${CANVAS_SIZE};
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#e5484d';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 ' + (label.length > 2 ? 13 : 17) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, size / 2, size / 2 + 1);
    return canvas.toDataURL('image/png');
  })()`;
}

function ensureRenderer(): BrowserWindow {
  if (renderer && !renderer.isDestroyed()) return renderer;
  renderer = new BrowserWindow({
    show: false,
    width: CANVAS_SIZE,
    height: CANVAS_SIZE,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true },
  });
  void renderer.loadURL('about:blank');
  return renderer;
}

/** A red circular badge showing `label`, or null when it could not be drawn. */
export async function renderOverlayIcon(label: string): Promise<NativeImage | null> {
  const cached = cache.get(label);
  if (cached) return cached;

  try {
    const window = ensureRenderer();
    if (window.webContents.isLoading()) {
      await new Promise<void>((resolve) =>
        window.webContents.once('did-finish-load', () => resolve()),
      );
    }
    const dataUrl = await window.webContents.executeJavaScript(drawScript(label));
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png')) return null;
    const image = nativeImage.createFromDataURL(dataUrl);
    if (image.isEmpty()) return null;
    cache.set(label, image);
    return image;
  } catch (error) {
    console.error('[threadbox] could not render the taskbar badge:', error);
    return null;
  }
}

/** Tear the hidden renderer down (called on quit so it does not keep the process alive). */
export function disposeOverlayRenderer(): void {
  if (renderer && !renderer.isDestroyed()) renderer.destroy();
  renderer = null;
  cache.clear();
}
