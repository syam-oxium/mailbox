import { describe, it, expect } from 'vitest';
import { resolveHuddleStoreDir } from '@app/lib/huddle-store-dir';

describe('resolveHuddleStoreDir (webmail read side ≡ SFU write side)', () => {
  it('honors an explicit HUDDLE_STORE_DIR over the chat-derived path', () => {
    expect(resolveHuddleStoreDir('/data/huddle', '/data/chat')).toBe('/data/huddle');
  });

  it('trims the env value before using it', () => {
    expect(resolveHuddleStoreDir('  /data/huddle  ', '/data/chat')).toBe('/data/huddle');
  });

  it('falls back to <chatStoreDir>/huddle when the env var is unset', () => {
    expect(resolveHuddleStoreDir(undefined, '/data/chat')).toBe('/data/chat/huddle');
  });

  it('treats a blank/whitespace env value as unset', () => {
    expect(resolveHuddleStoreDir('   ', '/data/chat')).toBe('/data/chat/huddle');
    expect(resolveHuddleStoreDir('', '/data/chat')).toBe('/data/chat/huddle');
  });

  it('still honors an explicit env dir when there is no chat store dir', () => {
    expect(resolveHuddleStoreDir('/data/huddle', undefined)).toBe('/data/huddle');
  });

  it('returns undefined (in-memory demo repo) when neither source is set', () => {
    expect(resolveHuddleStoreDir(undefined, undefined)).toBeUndefined();
    expect(resolveHuddleStoreDir('  ', undefined)).toBeUndefined();
  });
});
