import { describe, it, expect } from 'vitest';
import { computeScaledDimensions, resizeKeepingAspect } from './image-resize';

/**
 * Pure sizing maths for the editor's upload-optimise and in-editor aspect-locked resize. These run in
 * the node environment (no DOM) and pin the rules the DOM code relies on: integer outputs, longest-side
 * bounding, aspect-ratio preservation on drag, and clamping to [minW, maxW].
 */
describe('computeScaledDimensions', () => {
  it('scales a large landscape image so the longest side fits maxDim', () => {
    const { width, height } = computeScaledDimensions(4000, 3000, 1600);
    expect(width).toBe(1600);
    expect(height).toBe(1200);
  });

  it('scales a large portrait image so the longest side (height) fits maxDim', () => {
    const { width, height } = computeScaledDimensions(3000, 4000, 1600);
    expect(height).toBe(1600);
    expect(width).toBe(1200);
  });

  it('is a no-op when already within bounds (rounds, never upscales)', () => {
    expect(computeScaledDimensions(800, 600, 1600)).toEqual({ width: 800, height: 600 });
    expect(computeScaledDimensions(1599, 900, 1600)).toEqual({ width: 1599, height: 900 });
  });

  it('returns integer dimensions', () => {
    const { width, height } = computeScaledDimensions(1000, 333, 500);
    expect(Number.isInteger(width)).toBe(true);
    expect(Number.isInteger(height)).toBe(true);
  });

  it('guards against 0/NaN inputs', () => {
    expect(computeScaledDimensions(0, 100, 1600)).toEqual({ width: 0, height: 0 });
    expect(computeScaledDimensions(Number.NaN, 100, 1600)).toEqual({ width: 0, height: 0 });
    expect(computeScaledDimensions(100, 100, Number.NaN)).toEqual({ width: 100, height: 100 });
  });
});

describe('resizeKeepingAspect', () => {
  it('grows width by the drag delta and derives height from the original ratio', () => {
    const { width, height } = resizeKeepingAspect({
      startW: 400,
      startH: 300,
      dx: 200,
      minW: 32,
      maxW: 1000,
    });
    expect(width).toBe(600);
    expect(height).toBe(450); // 600 * (300/400)
  });

  it('shrinks width preserving the aspect ratio', () => {
    const { width, height } = resizeKeepingAspect({
      startW: 400,
      startH: 200,
      dx: -200,
      minW: 32,
      maxW: 1000,
    });
    expect(width).toBe(200);
    expect(height).toBe(100); // 200 * (200/400)
  });

  it('clamps the width up to minW', () => {
    const { width } = resizeKeepingAspect({
      startW: 100,
      startH: 100,
      dx: -500,
      minW: 32,
      maxW: 1000,
    });
    expect(width).toBe(32);
  });

  it('clamps the width down to maxW (the editor content width)', () => {
    const { width } = resizeKeepingAspect({
      startW: 400,
      startH: 300,
      dx: 5000,
      minW: 32,
      maxW: 640,
    });
    expect(width).toBe(640);
  });

  it('returns integer dimensions and never below 1', () => {
    const { width, height } = resizeKeepingAspect({
      startW: 300,
      startH: 17,
      dx: -290,
      minW: 1,
      maxW: 1000,
    });
    expect(Number.isInteger(width)).toBe(true);
    expect(Number.isInteger(height)).toBe(true);
    expect(width).toBeGreaterThanOrEqual(1);
    expect(height).toBeGreaterThanOrEqual(1);
  });
});
