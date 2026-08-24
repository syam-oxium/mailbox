import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  MIN_WINDOW_SIZE,
  normalizeServerUrl,
  parseConfig,
  withConfig,
} from '../../src/shared/config';

describe('normalizeServerUrl', () => {
  it('reduces an address to a bare origin', () => {
    expect(normalizeServerUrl('https://threadbox.space/mail/Inbox?x=1')).toBe(
      'https://threadbox.space',
    );
    expect(normalizeServerUrl('https://threadbox.space/')).toBe('https://threadbox.space');
  });

  it('assumes https when the user types a bare host', () => {
    expect(normalizeServerUrl('threadbox.space')).toBe('https://threadbox.space');
    expect(normalizeServerUrl('  threadbox.space  ')).toBe('https://threadbox.space');
  });

  it('keeps an explicit port and an explicit http scheme (self-hosted / local dev)', () => {
    expect(normalizeServerUrl('http://localhost:3000')).toBe('http://localhost:3000');
  });

  it('rejects schemes that must never be granted camera and notification access', () => {
    expect(normalizeServerUrl('file:///etc/passwd')).toBeNull();
    expect(normalizeServerUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeServerUrl('')).toBeNull();
    expect(normalizeServerUrl('   ')).toBeNull();
  });
});

describe('parseConfig', () => {
  it('returns defaults for anything that is not an object', () => {
    for (const raw of [null, undefined, 42, 'nope', []]) {
      expect(parseConfig(raw)).toEqual(DEFAULT_CONFIG);
    }
  });

  it('falls back per field, so one bad key does not discard the rest', () => {
    const parsed = parseConfig({
      serverUrl: 'https://mail.example.com',
      showBadge: 'yes',
      runInBackground: false,
    });
    expect(parsed.serverUrl).toBe('https://mail.example.com');
    expect(parsed.showBadge).toBe(DEFAULT_CONFIG.showBadge);
    expect(parsed.runInBackground).toBe(false);
  });

  it('replaces an unusable stored server rather than loading it', () => {
    expect(parseConfig({ serverUrl: 'file:///tmp/evil' }).serverUrl).toBe(DEFAULT_CONFIG.serverUrl);
  });

  it('clamps a saved window smaller than the app can lay out', () => {
    const { bounds } = parseConfig({ bounds: { width: 100, height: 80, maximized: true } });
    expect(bounds.width).toBe(MIN_WINDOW_SIZE.width);
    expect(bounds.height).toBe(MIN_WINDOW_SIZE.height);
    expect(bounds.maximized).toBe(true);
  });

  it('keeps a saved position but drops a non-numeric one', () => {
    expect(
      parseConfig({ bounds: { x: 20, y: 40, width: 1200, height: 800 } }).bounds,
    ).toMatchObject({ x: 20, y: 40 });
    expect(
      parseConfig({ bounds: { x: 'left', width: 1200, height: 800 } }).bounds.x,
    ).toBeUndefined();
  });
});

describe('withConfig', () => {
  it('returns a new object and leaves the original untouched', () => {
    const before = DEFAULT_CONFIG;
    const after = withConfig(before, { showBadge: false });
    expect(after).not.toBe(before);
    expect(before.showBadge).toBe(true);
    expect(after.showBadge).toBe(false);
  });
});
