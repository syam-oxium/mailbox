/**
 * Pure helpers for the composer's "@" people-mention menu (WhatsApp-style): token detection at the
 * caret, people filtering, and the insertion edit. DOM-free (same `FieldState` as composer-format)
 * so they are trivially unit-testable and never mutate their inputs — each returns a NEW state.
 *
 * Picking a person inserts `@their-email ` — the server action already resolves `@email` tokens
 * against the identity roster (`parseMentions`) and the message row renders them as pills, so no
 * new storage format is needed.
 */

import type { FieldState } from './composer-format';

/** A person offered in the mention menu. Same shape as the chats OrgUserVM. */
export interface MentionPerson {
  email: string;
  name: string;
}

/** An active @ token at the caret: `start` indexes the `@`, `query` is the text typed after it. */
export interface MentionToken {
  start: number;
  query: string;
}

/**
 * Find the active `@query` token at a collapsed caret, or null. The `@` must sit at the start of
 * its line or right after whitespace, so mid-word `@`s — including the second `@` of an already
 * inserted `@user@example.com` mention — never re-open the menu. The query is a short run of
 * name/email characters; a space or any other character ends the token.
 */
export function detectMentionToken(state: FieldState): MentionToken | null {
  const { value, selectionStart, selectionEnd } = state;
  if (selectionStart !== selectionEnd) return null;
  const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
  const segment = value.slice(lineStart, selectionStart);
  const match = /(?:^|\s)(@[A-Za-z0-9._+-]{0,40})$/.exec(segment);
  if (!match) return null;
  const token = match[1]!;
  return {
    start: lineStart + match.index + (match[0].length - token.length),
    query: token.slice(1).toLowerCase(),
  };
}

/** How many people the menu shows at most (the query narrows the rest into view). */
const MENTION_LIMIT = 8;

/**
 * The people matching `query`, capped for the menu. Empty query offers everyone (up to the cap);
 * otherwise a person matches when their email, full name, or any name word starts with the query
 * (case-insensitive), so "an" finds "Ananya Rao" and "ana@..." alike.
 */
export function filterMentionPeople(people: MentionPerson[], query: string): MentionPerson[] {
  const q = query.toLowerCase();
  const matches =
    q === ''
      ? people
      : people.filter((p) => {
          const name = p.name.toLowerCase();
          return (
            p.email.toLowerCase().startsWith(q) ||
            name.startsWith(q) ||
            name.split(/\s+/).some((w) => w.startsWith(q))
          );
        });
  return matches.slice(0, MENTION_LIMIT);
}

/**
 * Replace the `@query` token with `@email ` (trailing space so the token closes and typing
 * continues naturally), caret after the inserted mention.
 */
export function applyMention(
  state: FieldState,
  token: MentionToken,
  person: MentionPerson,
): FieldState {
  const { value, selectionStart } = state;
  const insert = `@${person.email} `;
  const nextValue = value.slice(0, token.start) + insert + value.slice(selectionStart);
  const caret = token.start + insert.length;
  return { value: nextValue, selectionStart: caret, selectionEnd: caret };
}
