import { describe, it, expect } from 'vitest';
import {
  applySlashCommand,
  detectSlashToken,
  filterSlashCommands,
  removeSlashToken,
  SLASH_COMMANDS,
} from '@app/app/mail/chats/thread/slash-commands';
import type { FieldState } from '@app/app/mail/chats/thread/composer-format';

/** Field state with a collapsed caret at `caret` (defaults to the end of the value). */
function field(value: string, caret = value.length): FieldState {
  return { value, selectionStart: caret, selectionEnd: caret };
}

describe('chats / slash-commands / detectSlashToken', () => {
  it('detects "/" at the start of the message and after whitespace', () => {
    expect(detectSlashToken(field('/'))).toEqual({ start: 0, query: '' });
    expect(detectSlashToken(field('/hea'))).toEqual({ start: 0, query: 'hea' });
    expect(detectSlashToken(field('note /h1'))).toEqual({ start: 5, query: 'h1' });
    expect(detectSlashToken(field('line one\n/cal'))).toEqual({ start: 9, query: 'cal' });
  });

  it('never triggers mid-word or inside URLs', () => {
    expect(detectSlashToken(field('a/b'))).toBeNull();
    expect(detectSlashToken(field('https://example.com/x'))).toBeNull();
  });

  it('ends the token at a space or any non-alphanumeric character', () => {
    expect(detectSlashToken(field('/h1 '))).toBeNull();
    expect(detectSlashToken(field('/h1 done'))).toBeNull();
    expect(detectSlashToken(field('/h-'))).toBeNull();
  });

  it('requires a collapsed caret and tracks the caret position, not the end of the value', () => {
    expect(detectSlashToken({ value: '/h1', selectionStart: 0, selectionEnd: 3 })).toBeNull();
    // Caret sits right after "/h" even though more text follows on the line.
    expect(detectSlashToken({ value: '/h tail', selectionStart: 2, selectionEnd: 2 })).toEqual({
      start: 0,
      query: 'h',
    });
  });
});

describe('chats / slash-commands / filterSlashCommands', () => {
  it('matches keywords by prefix and labels by substring; empty query matches all', () => {
    expect(filterSlashCommands('')).toHaveLength(SLASH_COMMANDS.length);
    expect(filterSlashCommands('h1').map((c) => c.id)).toEqual(['h1']);
    expect(filterSlashCommands('head').map((c) => c.id)).toEqual(['h1', 'h2', 'h3']);
    expect(filterSlashCommands('remind').map((c) => c.id)).toEqual(['calendar']);
    expect(filterSlashCommands('zzz')).toHaveLength(0);
  });

  it('hides the calendar command when includeCalendar is false', () => {
    const ids = filterSlashCommands('', { includeCalendar: false }).map((c) => c.id);
    expect(ids).not.toContain('calendar');
    expect(filterSlashCommands('cal', { includeCalendar: false })).toHaveLength(0);
  });
});

describe('chats / slash-commands / applySlashCommand', () => {
  it('replaces the token with the block prefix at the start of the line', () => {
    const token = { start: 0, query: 'h1' };
    expect(applySlashCommand(field('/h1'), 'h1', token)).toEqual({
      value: '# ',
      selectionStart: 2,
      selectionEnd: 2,
    });
  });

  it('prefixes the line even when text precedes the token', () => {
    const token = { start: 7, query: 'h2' };
    const next = applySlashCommand(field('agenda /h2'), 'h2', token);
    expect(next.value).toBe('## agenda ');
    expect(next.selectionStart).toBe(10);
  });

  it('converts an existing block line instead of stacking prefixes', () => {
    const token = { start: 8, query: 'h2' };
    const next = applySlashCommand(field('# title /h2'), 'h2', token);
    expect(next.value).toBe('## title ');
  });

  it('only touches the current line in a multi-line draft', () => {
    const token = { start: 6, query: 'bul' };
    const next = applySlashCommand(field('intro\n/bul', 10), 'bullet', token);
    expect(next.value).toBe('intro\n- ');
    expect(next.selectionStart).toBe(8);
  });

  it('inserts a divider on its own line, breaking out of a non-empty line', () => {
    expect(applySlashCommand(field('/div'), 'divider', { start: 0, query: 'div' }).value).toBe(
      '---\n',
    );
    const next = applySlashCommand(field('above /div'), 'divider', { start: 6, query: 'div' });
    expect(next.value).toBe('above \n---\n');
  });

  it('inserts a fence skeleton with the caret on the empty content line', () => {
    const next = applySlashCommand(field('/code'), 'code', { start: 0, query: 'code' });
    expect(next.value).toBe('```\n\n```');
    expect(next.selectionStart).toBe(4);
  });

  it('keeps trailing text on its own line below an inserted fence', () => {
    const next = applySlashCommand(
      { value: '/code tail', selectionStart: 5, selectionEnd: 5 },
      'code',
      {
        start: 0,
        query: 'code',
      },
    );
    expect(next.value).toBe('```\n\n```\n tail');
    expect(next.selectionStart).toBe(4);
  });
});

describe('chats / slash-commands / removeSlashToken', () => {
  it('deletes [token, caret) and parks the caret where the token began', () => {
    expect(removeSlashToken(field('see /cal'), { start: 4, query: 'cal' })).toEqual({
      value: 'see ',
      selectionStart: 4,
      selectionEnd: 4,
    });
  });
});
