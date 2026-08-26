'use client';

/**
 * Mark-preserving rich text surface for one heading/text block: a contentEditable whose HTML we
 * author from `Run[]` and parse back on input. Bold/italic/underline survive the round-trip
 * (unlike the old textarea editor, which flattened them), and variables live as non-editable
 * yellow chips. The focused instance registers itself in the editor context so the context
 * toolbar and the variables panel can act on the caret.
 */

import { useCallback, useEffect, useRef } from 'react';
import { cn } from '@email-platform/ui';
import type { Run } from '@email-platform/doc-authoring/domain/blocks';
import { useEditor } from './editor-context';
import { domToRuns, runsEqual, runsToHtml } from './run-text';

interface RunEditorProps {
  blockId: string;
  runs: Run[];
  className?: string;
  placeholder?: string;
  onRunsChange: (runs: Run[]) => void;
}

export function RunEditor({ blockId, runs, className, placeholder, onRunsChange }: RunEditorProps) {
  const { display, readOnly, present, setFocusedText, focusRequestId, requestFocus } = useEditor();
  const elRef = useRef<HTMLDivElement | null>(null);
  const lastRuns = useRef<Run[] | null>(null);
  const focused = useRef(false);

  // Insert-then-type: a freshly inserted block asks for the caret via the one-shot focus request.
  useEffect(() => {
    if (focusRequestId !== blockId) return;
    requestFocus(null);
    const el = elRef.current;
    if (!el) return;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [blockId, focusRequestId, requestFocus]);

  // Substituted, inert rendering for present mode — no chips, no editing chrome.
  const editable = !readOnly && !present;

  // Push model → DOM only when the DOM doesn't already reflect it (external updates: undo,
  // variable-value changes, drops). While focused, an equal-runs update is skipped so the caret
  // never jumps mid-typing.
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    if (lastRuns.current && runsEqual(lastRuns.current, runs) && focused.current) return;
    const html = runsToHtml(runs, display);
    if (el.innerHTML !== html) el.innerHTML = html;
    lastRuns.current = runs;
  }, [runs, display]);

  const emit = useCallback(() => {
    const el = elRef.current;
    if (!el) return;
    const next = domToRuns(el);
    lastRuns.current = next;
    onRunsChange(next);
  }, [onRunsChange]);

  const execMark = useCallback(
    (mark: 'bold' | 'italic' | 'underline') => {
      const el = elRef.current;
      if (!el) return;
      el.focus();
      document.execCommand(mark);
      emit();
    },
    [emit],
  );

  const insertVariable = useCallback(
    (name: string) => {
      const el = elRef.current;
      if (!el) return;
      el.focus();
      const chip = document.createElement('span');
      chip.setAttribute('data-var', name);
      chip.setAttribute('contenteditable', 'false');
      chip.className = 'doc-var';
      chip.textContent = `[${name}]`;
      const selection = window.getSelection();
      let range: Range | null = null;
      if (selection && selection.rangeCount > 0) {
        const candidate = selection.getRangeAt(0);
        if (el.contains(candidate.commonAncestorContainer)) range = candidate;
      }
      if (!range) {
        range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
      }
      range.deleteContents();
      range.insertNode(chip);
      range.setStartAfter(chip);
      range.collapse(true);
      selection?.removeAllRanges();
      selection?.addRange(range);
      emit();
    },
    [emit],
  );

  const register = useCallback(() => {
    const el = elRef.current;
    if (!el) return;
    focused.current = true;
    setFocusedText({ blockId, el, insertVariable, execMark });
  }, [blockId, execMark, insertVariable, setFocusedText]);

  const unregister = useCallback(() => {
    focused.current = false;
    // Deferred: a toolbar mousedown (which prevents default) keeps focus here, so this only
    // fires on a real focus move — and a sibling RunEditor's focus wins the race by running later.
    setTimeout(() => {
      if (!focused.current) {
        setFocusedText((prev) => (prev?.blockId === blockId ? null : prev));
      }
    }, 120);
  }, [blockId, setFocusedText]);

  if (!editable) {
    return (
      <div
        className={cn('whitespace-pre-wrap', className)}
        // Authored HTML: runsToHtml escapes all text; chips carry no handlers.
        dangerouslySetInnerHTML={{ __html: runsToHtml(runs, display) }}
      />
    );
  }

  return (
    <div
      ref={elRef}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label="Text"
      data-placeholder={placeholder}
      className={cn(
        'doc-run-editor min-h-[1.4em] outline-none focus:outline-none',
        'whitespace-pre-wrap break-words',
        className,
      )}
      onInput={emit}
      onFocus={register}
      onBlur={unregister}
      onKeyDown={(e) => {
        const meta = e.metaKey || e.ctrlKey;
        if (!meta) return;
        const key = e.key.toLowerCase();
        if (key === 'b' || key === 'i' || key === 'u') {
          e.preventDefault();
          execMark(key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'underline');
        }
        // Cmd+Z / Shift+Cmd+Z bubble to the document-level handler (model undo), but the
        // browser's own contentEditable undo must not fight it.
        if (key === 'z') e.preventDefault();
      }}
      onPaste={(e) => {
        e.preventDefault();
        const text = e.clipboardData.getData('text/plain');
        if (text) document.execCommand('insertText', false, text);
        emit();
      }}
    />
  );
}
