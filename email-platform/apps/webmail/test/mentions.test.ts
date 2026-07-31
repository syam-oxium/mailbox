import { describe, it, expect } from 'vitest';
import {
  applyMention,
  detectMentionToken,
  filterMentionPeople,
} from '@app/app/mail/chats/thread/mentions';
import type { FieldState } from '@app/app/mail/chats/thread/composer-format';

/** Field state with a collapsed caret at `caret` (defaults to the end of the value). */
function field(value: string, caret = value.length): FieldState {
  return { value, selectionStart: caret, selectionEnd: caret };
}

const PEOPLE = [
  { email: 'ada@partner.com', name: 'Ada Byron' },
  { email: 'sam@acme.com', name: 'Sam Rivera' },
  { email: 'ananya@acme.com', name: 'Ananya Rao' },
];

describe('chats / mentions / detectMentionToken', () => {
  it('detects "@" at line start and after whitespace, tracking the typed query', () => {
    expect(detectMentionToken(field('@'))).toEqual({ start: 0, query: '' });
    expect(detectMentionToken(field('@ad'))).toEqual({ start: 0, query: 'ad' });
    expect(detectMentionToken(field('ping @sam'))).toEqual({ start: 5, query: 'sam' });
    expect(detectMentionToken(field('line\n@an'))).toEqual({ start: 5, query: 'an' });
  });

  it('never triggers mid-word — including the second @ of an inserted email mention', () => {
    expect(detectMentionToken(field('a@b'))).toBeNull();
    expect(detectMentionToken(field('ping @sam@acme.com'))).toBeNull();
  });

  it('ends the token at a space and requires a collapsed caret', () => {
    expect(detectMentionToken(field('@sam '))).toBeNull();
    expect(detectMentionToken({ value: '@sam', selectionStart: 0, selectionEnd: 4 })).toBeNull();
  });
});

describe('chats / mentions / filterMentionPeople', () => {
  it('matches email, full name, or any name word by prefix; empty query offers everyone', () => {
    expect(filterMentionPeople(PEOPLE, '')).toHaveLength(3);
    expect(filterMentionPeople(PEOPLE, 'ada').map((p) => p.email)).toEqual(['ada@partner.com']);
    // "r" matches the name words "Rivera" and "Rao".
    expect(filterMentionPeople(PEOPLE, 'r').map((p) => p.email)).toEqual([
      'sam@acme.com',
      'ananya@acme.com',
    ]);
    expect(filterMentionPeople(PEOPLE, 'an').map((p) => p.email)).toEqual(['ananya@acme.com']);
    expect(filterMentionPeople(PEOPLE, 'zzz')).toHaveLength(0);
  });

  it('caps the list at eight people', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      email: `user${i}@acme.com`,
      name: `User ${i}`,
    }));
    expect(filterMentionPeople(many, '')).toHaveLength(8);
  });
});

describe('chats / mentions / applyMention', () => {
  it('replaces the token with "@email " and parks the caret after it', () => {
    const next = applyMention(field('ping @sa'), { start: 5, query: 'sa' }, PEOPLE[1]!);
    expect(next.value).toBe('ping @sam@acme.com ');
    expect(next.selectionStart).toBe('ping @sam@acme.com '.length);
  });

  it('keeps text after the caret intact', () => {
    const next = applyMention(
      { value: '@ad can you review?', selectionStart: 3, selectionEnd: 3 },
      { start: 0, query: 'ad' },
      PEOPLE[0]!,
    );
    expect(next.value).toBe('@ada@partner.com  can you review?');
  });
});
