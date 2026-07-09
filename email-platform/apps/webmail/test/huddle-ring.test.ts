import { describe, it, expect } from 'vitest';
import { sanitizeEmailHtml } from '@email-platform/ui';
import {
  buildRingMessageHtml,
  parseHuddleRing,
  huddleJoinUrl,
} from '@app/app/mail/chats/huddle/ring';

describe('huddleJoinUrl', () => {
  it('builds the auto-join deep link with an encoded conversation id', () => {
    expect(huddleJoinUrl('channel-1')).toBe('/mail/chats?c=channel-1&huddle=1');
    expect(huddleJoinUrl('dm:a|b')).toBe('/mail/chats?c=dm%3Aa%7Cb&huddle=1');
  });
});

describe('buildRingMessageHtml ↔ parseHuddleRing (round-trip)', () => {
  it('a built ring message parses back to its conversation id — raw', () => {
    const html = buildRingMessageHtml('sam@acme.com', 'planning', 'channel-1');
    expect(html).toContain('🎧');
    expect(html).toContain('Join huddle');
    expect(parseHuddleRing(html)).toEqual({ conversationId: 'channel-1' });
  });

  it('still parses AFTER the sanitizer pass the action applies before storing', () => {
    const stored = sanitizeEmailHtml(buildRingMessageHtml('sam@acme.com', 'planning', 'channel-1'));
    expect(parseHuddleRing(stored)).toEqual({ conversationId: 'channel-1' });
  });

  it('round-trips an id that needs percent-encoding', () => {
    const stored = sanitizeEmailHtml(buildRingMessageHtml('sam@acme.com', 'ops', 'dm:a|b'));
    expect(parseHuddleRing(stored)).toEqual({ conversationId: 'dm:a|b' });
  });

  it('escapes HTML in the ringer name and channel name', () => {
    const html = buildRingMessageHtml('sam@acme.com', '<img onerror=x>', 'channel-1');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});

describe('parseHuddleRing — negative cases', () => {
  it('ignores an ordinary message that merely contains a chats link', () => {
    expect(parseHuddleRing('see /mail/chats?c=channel-1&huddle=1 for details')).toBeNull();
  });

  it('ignores the 🎧 emoji without a join link', () => {
    expect(parseHuddleRing('🎧 loving this playlist')).toBeNull();
  });

  it('accepts the &amp;-encoded separator a serializer may produce', () => {
    const body = '🎧 <a href="/mail/chats?c=channel-1&amp;huddle=1">Join huddle</a>';
    expect(parseHuddleRing(body)).toEqual({ conversationId: 'channel-1' });
  });

  it('returns null for an empty body', () => {
    expect(parseHuddleRing('')).toBeNull();
  });
});
