import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  pickRecordingMime,
  recordGridCols,
  formatElapsed,
} from '@app/app/mail/chats/huddle/use-huddle-recorder';

describe('huddle recorder — pure helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('formatElapsed', () => {
    it('renders mm:ss zero-padded', () => {
      expect(formatElapsed(0)).toBe('00:00');
      expect(formatElapsed(5)).toBe('00:05');
      expect(formatElapsed(65)).toBe('01:05');
      expect(formatElapsed(600)).toBe('10:00');
      expect(formatElapsed(3661)).toBe('61:01');
    });

    it('floors fractional seconds and clamps negatives to zero', () => {
      expect(formatElapsed(9.9)).toBe('00:09');
      expect(formatElapsed(-5)).toBe('00:00');
    });
  });

  describe('recordGridCols', () => {
    it('grows the column count with participant count', () => {
      expect(recordGridCols(1)).toBe(1);
      expect(recordGridCols(2)).toBe(2);
      expect(recordGridCols(4)).toBe(2);
      expect(recordGridCols(5)).toBe(3);
      expect(recordGridCols(9)).toBe(3);
      expect(recordGridCols(10)).toBe(4);
    });

    it('never returns fewer than 1 column', () => {
      expect(recordGridCols(0)).toBe(1);
    });
  });

  describe('pickRecordingMime', () => {
    it('returns "" when MediaRecorder is unavailable', () => {
      vi.stubGlobal('MediaRecorder', undefined);
      expect(pickRecordingMime()).toBe('');
    });

    it('prefers vp9 when supported', () => {
      vi.stubGlobal('MediaRecorder', {
        isTypeSupported: (t: string) => t === 'video/webm;codecs=vp9,opus',
      });
      expect(pickRecordingMime()).toBe('video/webm;codecs=vp9,opus');
    });

    it('falls back to a supported codec when vp9 is unavailable', () => {
      vi.stubGlobal('MediaRecorder', {
        isTypeSupported: (t: string) => t === 'video/webm',
      });
      expect(pickRecordingMime()).toBe('video/webm');
    });

    it('returns "" when nothing is supported', () => {
      vi.stubGlobal('MediaRecorder', { isTypeSupported: () => false });
      expect(pickRecordingMime()).toBe('');
    });

    it('treats a throwing isTypeSupported as unsupported', () => {
      vi.stubGlobal('MediaRecorder', {
        isTypeSupported: () => {
          throw new Error('boom');
        },
      });
      expect(pickRecordingMime()).toBe('');
    });
  });
});
