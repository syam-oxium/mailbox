/**
 * Pure image-sizing maths for the rich-text editor (client-side upload optimise + in-editor resize).
 *
 * No DOM, no side effects, deterministic — so the scaling/clamping rules can be machine-verified in
 * CI rather than exercised through a real canvas or pointer. Both helpers return INTEGER dimensions
 * because the editor writes them into the `width`/`height` HTML attributes (bare integers, no "px"),
 * which is exactly what the email sanitiser preserves.
 */

export interface Dimensions {
  width: number;
  height: number;
}

/** True for a finite, strictly-positive number (guards against 0/NaN/Infinity inputs). */
function isPositiveFinite(n: number): boolean {
  return Number.isFinite(n) && n > 0;
}

/**
 * Scale a natural width/height so the LONGEST side is <= `maxDim`, preserving aspect ratio. Already
 * within bounds → the integers are returned unchanged (rounded, never upscaled). Guards against
 * 0/NaN/Infinity by falling back to safe integers.
 */
export function computeScaledDimensions(
  naturalW: number,
  naturalH: number,
  maxDim: number,
): Dimensions {
  if (!isPositiveFinite(naturalW) || !isPositiveFinite(naturalH)) {
    return { width: 0, height: 0 };
  }
  const longest = Math.max(naturalW, naturalH);
  if (!isPositiveFinite(maxDim) || longest <= maxDim) {
    return { width: Math.round(naturalW), height: Math.round(naturalH) };
  }
  const scale = maxDim / longest;
  return {
    width: Math.max(1, Math.round(naturalW * scale)),
    height: Math.max(1, Math.round(naturalH * scale)),
  };
}

export interface ResizeInput {
  /** The image's current rendered width (drag start). */
  startW: number;
  /** The image's current rendered height (drag start) — sets the aspect ratio. */
  startH: number;
  /** Horizontal pointer delta since drag start (px). Positive grows, negative shrinks. */
  dx: number;
  /** Smallest allowed width (e.g. 32). */
  minW: number;
  /** Largest allowed width (e.g. the editor content width). */
  maxW: number;
}

/**
 * Given a drag delta, return a NEW integer width clamped to `[minW, maxW]` with the height derived
 * from the ORIGINAL aspect ratio (`startH / startW`). Never returns a dimension below 1. Deterministic
 * and DOM-free so the drag physics can be unit-tested without a pointer.
 */
export function resizeKeepingAspect({ startW, startH, dx, minW, maxW }: ResizeInput): Dimensions {
  if (!isPositiveFinite(startW) || !isPositiveFinite(startH)) {
    return { width: Math.max(1, Math.round(minW) || 1), height: 1 };
  }
  const lower = Math.max(1, Math.round(minW));
  const upper = Math.max(lower, Math.round(maxW));
  const ratio = startH / startW;
  const target = Math.round(startW + dx);
  const width = Math.min(upper, Math.max(lower, target));
  const height = Math.max(1, Math.round(width * ratio));
  return { width, height };
}
