import { describe, it, expect } from 'vitest';
import { formatBytes, formatDuration } from '@app/app/mail/chats/thread/attachment-format';

describe('attachment formatters', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(1_500_000)).toBe('1.4 MB');
    expect(formatBytes(20 * 1024 * 1024)).toBe('20 MB');
  });

  it('formats playback duration as m:ss (rounding up)', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(400)).toBe('0:01');
    expect(formatDuration(3000)).toBe('0:03');
    expect(formatDuration(65_000)).toBe('1:05');
    expect(formatDuration(undefined)).toBe('0:00');
  });
});
