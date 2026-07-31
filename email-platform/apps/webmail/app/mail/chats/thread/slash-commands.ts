/**
 * Pure helpers for the composer's Notion-style "/" command menu: token detection at the caret,
 * command filtering, and the textarea edits each command performs. DOM-free (they operate on the
 * same `FieldState` as composer-format) so they are trivially unit-testable and never mutate their
 * inputs — each returns a NEW state.
 *
 * Block commands write the line-anchored markdown that `chatMarkdownToHtml` renders (`# `, `- `,
 * `1. `, `> `, `---`, ``` fences). The `calendar` command is special-cased by the composer: it
 * opens the date-mention picker instead of editing text here.
 */

import type { FieldState } from './composer-format';

export type SlashCommandId =
  'h1' | 'h2' | 'h3' | 'bullet' | 'numbered' | 'quote' | 'divider' | 'code' | 'calendar';

export interface SlashCommand {
  id: SlashCommandId;
  label: string;
  /** Short description shown under the label in the menu. */
  hint: string;
  /** Lowercase filter terms; a query matches when any keyword starts with it. */
  keywords: string[];
}

export const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: 'h1',
    label: 'Heading 1',
    hint: 'Big section heading',
    keywords: ['h1', 'heading', 'title'],
  },
  {
    id: 'h2',
    label: 'Heading 2',
    hint: 'Medium section heading',
    keywords: ['h2', 'heading', 'subtitle'],
  },
  { id: 'h3', label: 'Heading 3', hint: 'Small section heading', keywords: ['h3', 'heading'] },
  {
    id: 'bullet',
    label: 'Bulleted list',
    hint: 'Simple bulleted list',
    keywords: ['bullet', 'list', 'ul', 'unordered'],
  },
  {
    id: 'numbered',
    label: 'Numbered list',
    hint: 'List with numbering',
    keywords: ['numbered', 'list', 'ol', 'ordered', '1'],
  },
  {
    id: 'quote',
    label: 'Quote',
    hint: 'Capture a quote',
    keywords: ['quote', 'blockquote', 'cite'],
  },
  {
    id: 'divider',
    label: 'Divider',
    hint: 'Visually divide the message',
    keywords: ['divider', 'hr', 'rule', 'separator', 'line'],
  },
  {
    id: 'code',
    label: 'Code block',
    hint: 'Multi-line code snippet',
    keywords: ['code', 'codeblock', 'snippet', 'pre'],
  },
  {
    id: 'calendar',
    label: 'Calendar date',
    hint: 'Mention a date — adds it to your calendar and emails a reminder',
    keywords: ['calendar', 'date', 'remind', 'reminder', 'event', 'schedule', 'meeting'],
  },
];

/** An active slash token at the caret: `start` indexes the `/`, `query` is the text typed after it. */
export interface SlashToken {
  start: number;
  query: string;
}

/**
 * Find the active `/query` token at a collapsed caret, or null. The `/` must sit at the start of
 * its line or right after whitespace (so mid-word slashes like `a/b` and URLs never trigger), and
 * the query is a short alphanumeric run — a space or any other character ends the token, closing
 * the menu naturally as the user keeps typing a plain sentence.
 */
export function detectSlashToken(state: FieldState): SlashToken | null {
  const { value, selectionStart, selectionEnd } = state;
  if (selectionStart !== selectionEnd) return null;
  const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
  const segment = value.slice(lineStart, selectionStart);
  const match = /(?:^|\s)(\/[A-Za-z0-9]{0,20})$/.exec(segment);
  if (!match) return null;
  const token = match[1]!;
  return {
    start: lineStart + match.index + (match[0].length - token.length),
    query: token.slice(1).toLowerCase(),
  };
}

/** The commands whose label or keywords match `query` (empty query matches all), in menu order. */
export function filterSlashCommands(
  query: string,
  opts?: { includeCalendar?: boolean },
): SlashCommand[] {
  const q = query.toLowerCase();
  return SLASH_COMMANDS.filter((c) => {
    if (c.id === 'calendar' && opts?.includeCalendar === false) return false;
    if (q === '') return true;
    return c.keywords.some((k) => k.startsWith(q)) || c.label.toLowerCase().includes(q);
  });
}

/** Delete `[token.start, caret)` from the value, leaving the caret where the token began. */
export function removeSlashToken(state: FieldState, token: SlashToken): FieldState {
  const { value, selectionStart } = state;
  return {
    value: value.slice(0, token.start) + value.slice(selectionStart),
    selectionStart: token.start,
    selectionEnd: token.start,
  };
}

/** The markdown prefix each line-prefix command writes at the start of the current line. */
const LINE_PREFIXES: Partial<Record<SlashCommandId, string>> = {
  h1: '# ',
  h2: '## ',
  h3: '### ',
  bullet: '- ',
  numbered: '1. ',
  quote: '> ',
};

/** A leading block prefix already on a line (so picking a new block CONVERTS instead of stacking). */
const EXISTING_PREFIX_RE = /^(#{1,3} |[-*] |\d{1,3}[.)] |> )/;

/**
 * Apply a block command: remove the `/query` token, then edit the current line (or insert the
 * divider / fence skeleton at the caret). Returns the new field state with the caret placed ready
 * to type. The `calendar` command is not handled here — the composer intercepts it.
 */
export function applySlashCommand(
  state: FieldState,
  id: SlashCommandId,
  token: SlashToken,
): FieldState {
  const removed = removeSlashToken(state, token);
  const { value, selectionStart: caret } = removed;
  const lineStart = value.lastIndexOf('\n', caret - 1) + 1;
  const lineEndRaw = value.indexOf('\n', lineStart);
  const lineEnd = lineEndRaw === -1 ? value.length : lineEndRaw;

  const prefix = LINE_PREFIXES[id];
  if (prefix) {
    // Convert the line: strip any existing block prefix, then write the new one at line start.
    const line = value.slice(lineStart, lineEnd);
    const stripped = line.replace(EXISTING_PREFIX_RE, '');
    const delta = line.length - stripped.length;
    const nextValue = value.slice(0, lineStart) + prefix + stripped + value.slice(lineEnd);
    const nextCaret = Math.max(lineStart + prefix.length, caret - delta + prefix.length);
    return { value: nextValue, selectionStart: nextCaret, selectionEnd: nextCaret };
  }

  const beforeOnLine = value.slice(lineStart, caret);
  const afterOnLine = value.slice(caret, lineEnd);

  if (id === 'divider') {
    // `---` must sit alone on its line; break out of a non-empty line on either side.
    const insert = (beforeOnLine ? '\n' : '') + '---' + '\n';
    const nextValue = value.slice(0, caret) + insert + value.slice(caret);
    const nextCaret = caret + insert.length;
    return { value: nextValue, selectionStart: nextCaret, selectionEnd: nextCaret };
  }

  if (id === 'code') {
    // Open fence, empty content line (caret lands there), close fence on its own line.
    const open = (beforeOnLine ? '\n' : '') + '```\n';
    const close = '\n```' + (afterOnLine ? '\n' : '');
    const nextValue = value.slice(0, caret) + open + close + value.slice(caret);
    const nextCaret = caret + open.length;
    return { value: nextValue, selectionStart: nextCaret, selectionEnd: nextCaret };
  }

  return removed;
}
