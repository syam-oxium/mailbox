'use client';

import { computeScaledDimensions } from './image-resize';

/**
 * Browser-only image optimiser used before device upload in the rich-text editor. Large rasters are
 * downscaled and re-encoded so the upload stays small, while the result is kept STRICTLY within the
 * upload route's allowlist (png/jpeg/gif/webp) and its 5 MB cap.
 *
 * Defensive by design: GIFs (animation) and non-raster/unknown types are returned unchanged, and any
 * engine lacking canvas/toBlob/createImageBitmap (e.g. jsdom under test) falls straight back to the
 * original file so uploads still work everywhere. Any failure mid-flight also falls back to the input.
 */

/** MIME types we re-encode. GIF is deliberately excluded to preserve animation. */
const OPTIMISABLE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

/** Above this original size we accept a smaller re-encode even if the pixels already fit `maxDim`. */
const REENCODE_SIZE_THRESHOLD = 512 * 1024;

export interface OptimizeImageOptions {
  /** Longest-side pixel bound for the output raster. */
  maxDim?: number;
  /** Lossy encode quality (jpeg/webp) in the 0–1 range; ignored for png. */
  quality?: number;
}

/** True when the current engine exposes everything the optimiser needs (skips jsdom, old engines). */
function canOptimizeInBrowser(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof createImageBitmap === 'function' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.toBlob === 'function'
  );
}

/** Promise wrapper around canvas.toBlob (which is callback-based and may yield null). */
function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, quality));
}

/**
 * Downscale + re-encode `file` when it is a large raster; otherwise return it unchanged. The output
 * blob is only adopted when it is actually SMALLER than the original AND either the source exceeded
 * `maxDim` on its longest side OR the original was larger than ~512 KB — so a small in-bounds image is
 * never needlessly re-encoded.
 */
export async function optimizeImageFile(
  file: File,
  { maxDim = 1600, quality = 0.85 }: OptimizeImageOptions = {},
): Promise<File | Blob> {
  if (file.type === 'image/gif' || !OPTIMISABLE_TYPES.has(file.type) || !canOptimizeInBrowser()) {
    return file;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const { width: natW, height: natH } = bitmap;
    const { width, height } = computeScaledDimensions(natW, natH, maxDim);
    const exceededMax = Math.max(natW, natH) > maxDim;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close?.();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await canvasToBlob(canvas, file.type, quality);
    if (!blob) return file;
    const worthIt = (exceededMax || file.size > REENCODE_SIZE_THRESHOLD) && blob.size < file.size;
    return worthIt ? blob : file;
  } catch {
    return file;
  }
}
