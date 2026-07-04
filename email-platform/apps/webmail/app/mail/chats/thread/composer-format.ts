/**
 * Pure helpers for the composer's formatting toolbar: they compute how a textarea's value and
 * selection change when a mark is applied. Kept free of the DOM so they are trivially unit-testable
 * and never mutate their inputs — each returns a NEW `{ value, selectionStart, selectionEnd }`.
 */

/** The five inline marks the toolbar can wrap a selection with (link is handled separately). */
export type InlineMark = 'bold' | 'italic' | 'strike' | 'code';

/** The marker characters each mark wraps a selection with; they must match `chatMarkdownToHtml`. */
const MARKERS: Record<InlineMark, string> = {
  bold: '*',
  italic: '_',
  strike: '~',
  code: '`',
};

/** A textarea's editable state: the full value plus the current selection range. */
export interface FieldState {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

/**
 * Wrap (or unwrap) the current selection with a mark's markers. When text is selected it is wrapped
 * and the new selection spans the wrapped text (so a second click toggles it back off). When nothing
 * is selected, empty markers are inserted and the caret is placed between them, ready to type. Toggle
 * detection is exact: a selection already flanked by (or already containing) the markers is unwrapped.
 */
export function applyInlineMark(state: FieldState, mark: InlineMark): FieldState {
  const marker = MARKERS[mark];
  const { value, selectionStart, selectionEnd } = state;
  const selected = value.slice(selectionStart, selectionEnd);

  // Toggle off: the selection is exactly `marker…marker` — strip the markers.
  if (
    selected.length >= marker.length * 2 &&
    selected.startsWith(marker) &&
    selected.endsWith(marker)
  ) {
    const inner = selected.slice(marker.length, selected.length - marker.length);
    const nextValue = value.slice(0, selectionStart) + inner + value.slice(selectionEnd);
    return {
      value: nextValue,
      selectionStart,
      selectionEnd: selectionStart + inner.length,
    };
  }

  // Toggle off: the selection is flanked by markers just OUTSIDE it — strip those instead.
  const before = value.slice(Math.max(0, selectionStart - marker.length), selectionStart);
  const after = value.slice(selectionEnd, selectionEnd + marker.length);
  if (before === marker && after === marker) {
    const nextValue =
      value.slice(0, selectionStart - marker.length) +
      selected +
      value.slice(selectionEnd + marker.length);
    return {
      value: nextValue,
      selectionStart: selectionStart - marker.length,
      selectionEnd: selectionEnd - marker.length,
    };
  }

  // Wrap: insert markers around the selection (or an empty pair with the caret between).
  const wrapped = `${marker}${selected}${marker}`;
  const nextValue = value.slice(0, selectionStart) + wrapped + value.slice(selectionEnd);
  return {
    value: nextValue,
    selectionStart: selectionStart + marker.length,
    selectionEnd: selectionStart + marker.length + selected.length,
  };
}

/**
 * Insert a `[text](url)` link at the selection. `text` defaults to the currently-selected text (or a
 * fallback of the URL) so a user who selected a word and clicked Link gets `[word](url)`. The new
 * selection spans the inserted link so it is easy to see / undo.
 */
export function applyLink(state: FieldState, url: string, text?: string): FieldState {
  const { value, selectionStart, selectionEnd } = state;
  const selected = value.slice(selectionStart, selectionEnd);
  const label = (text && text.trim()) || selected.trim() || url;
  const snippet = `[${label}](${url})`;
  const nextValue = value.slice(0, selectionStart) + snippet + value.slice(selectionEnd);
  return {
    value: nextValue,
    selectionStart,
    selectionEnd: selectionStart + snippet.length,
  };
}
