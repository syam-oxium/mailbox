'use client';

import { useId, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Button,
  Textarea,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  cn,
  hasChatMarkdown,
} from '@email-platform/ui';
import { ArrowUp, Type } from 'lucide-react';
import { FormattingToolbar } from './formatting-toolbar';
import { LinkDialog } from './link-dialog';
import { applyInlineMark, applyLink, type FieldState, type InlineMark } from './composer-format';
import type { ComposerProps } from './types';

/**
 * The chat message composer, rebuilt as a themed "prompt-box": a white, elevated, rounded card on the
 * beige canvas with an animated pill formatting toolbar and a single morphing send button. The look is
 * adapted from the user's AI prompt-box reference, mapped onto our tokens (bg-card / border-border /
 * text-foreground / muted-foreground / bg-primary), with the reference's AI-assistant toggles and
 * voice recorder dropped in favour of real text-formatting controls.
 *
 * Contract (unchanged): Enter sends, Shift+Enter inserts a newline, empty/whitespace never sends, the
 * body clears on submit, `disabled` disables, and `onInput` still fires (drives the typing indicator).
 * When the message carries formatting marks it is emitted with `{ format: 'markdown' }` so the server
 * action can transform + store it as sanitized HTML; otherwise it is emitted as plain text.
 */
export function Composer({ placeholder, disabled = false, onSend, onInput }: ComposerProps) {
  const [body, setBody] = useState('');
  const [showToolbar, setShowToolbar] = useState(true);
  const [linkOpen, setLinkOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  // Unique field id so multiple composers (main pane + thread panel) never collide on one `id`.
  const fieldId = useId();

  const isEmpty = body.trim() === '';
  // Whether the user applied a formatting mark (toolbar / shortcut / link) to THIS draft. We emit
  // `{ format: 'markdown' }` ONLY when they did — never by sniffing the text — so an ordinary message
  // like "2 * 3 * 4" or "snake_case_var" is sent verbatim as plain text, not silently reinterpreted.
  const didFormat = useRef(false);

  const submit = () => {
    if (disabled) return;
    const trimmed = body.trim();
    if (!trimmed) return;
    // Format when the user used a toolbar control OR typed valid markdown (Slack-style). The strict
    // flanking rules in `hasChatMarkdown` mean ordinary text like "2 * 3 * 4" is never reinterpreted.
    const formatted = didFormat.current || hasChatMarkdown(trimmed);
    setBody('');
    didFormat.current = false;
    onSend(trimmed, formatted ? { format: 'markdown' } : undefined);
  };

  /** Read the live textarea selection so a mark wraps exactly what the user highlighted. */
  const readField = (): FieldState => {
    const el = textareaRef.current;
    if (!el) return { value: body, selectionStart: body.length, selectionEnd: body.length };
    return {
      value: el.value,
      selectionStart: el.selectionStart ?? el.value.length,
      selectionEnd: el.selectionEnd ?? el.value.length,
    };
  };

  /** Commit a new field state back into React + the DOM, restoring the computed selection. */
  const commitField = (next: FieldState) => {
    setBody(next.value);
    if (next.value.trim()) onInput?.();
    // Restore the caret/selection after React paints the new value.
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.selectionStart, next.selectionEnd);
    });
  };

  const onMark = (mark: InlineMark) => {
    if (disabled) return;
    didFormat.current = true;
    commitField(applyInlineMark(readField(), mark));
  };

  const onInsertLink = (url: string, text: string) => {
    didFormat.current = true;
    commitField(applyLink(readField(), url, text));
  };

  const selectedText = () => {
    const { value, selectionStart, selectionEnd } = readField();
    return value.slice(selectionStart, selectionEnd);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends; Shift+Enter falls through to a newline.
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
      return;
    }
    // Cmd/Ctrl+B / Cmd/Ctrl+I toggle bold/italic on the selection.
    if ((e.metaKey || e.ctrlKey) && !e.altKey) {
      const key = e.key.toLowerCase();
      if (key === 'b') {
        e.preventDefault();
        onMark('bold');
      } else if (key === 'i') {
        e.preventDefault();
        onMark('italic');
      }
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {/* The elevated rounded prompt-box: white card, soft border + shadow, on the beige canvas. */}
      <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm focus-within:ring-2 focus-within:ring-ring">
        <label htmlFor={fieldId} className="sr-only">
          {placeholder}
        </label>
        <Textarea
          id={fieldId}
          ref={textareaRef}
          value={body}
          rows={1}
          disabled={disabled}
          placeholder={placeholder}
          className="max-h-40 min-h-[2rem] w-full resize-none border-0 bg-transparent p-0 text-sm text-foreground shadow-none focus-visible:ring-0"
          onChange={(e) => {
            setBody(e.target.value);
            // A cleared draft resets the formatting intent so the next plain message stays plain.
            if (!e.target.value.trim()) didFormat.current = false;
            if (e.target.value.trim()) onInput?.();
          }}
          onKeyDown={onKeyDown}
        />

        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            {/* Slack's "Aa": show / hide the formatting toolbar. */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={showToolbar ? 'Hide formatting' : 'Show formatting'}
                  aria-pressed={showToolbar}
                  className="size-8 shrink-0 rounded-full text-muted-foreground"
                  onClick={() => setShowToolbar((s) => !s)}
                >
                  <Type className="size-4" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{showToolbar ? 'Hide formatting' : 'Show formatting'}</TooltipContent>
            </Tooltip>

            <AnimatePresence initial={false}>
              {showToolbar && (
                <FormattingToolbar
                  key="toolbar"
                  disabled={disabled}
                  onMark={onMark}
                  onLink={() => setLinkOpen(true)}
                />
              )}
            </AnimatePresence>
          </div>

          {/* The single morphing send button: springs in scale when the message becomes non-empty. */}
          <motion.div
            animate={{ scale: isEmpty ? 0.92 : 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 26 }}
          >
            <Button
              type="submit"
              size="icon"
              aria-label="Send"
              disabled={disabled || isEmpty}
              className={cn(
                'size-8 shrink-0 rounded-full bg-primary text-primary-foreground',
                'hover:bg-primary/90',
              )}
            >
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
          </motion.div>
        </div>
      </div>

      <LinkDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        initialText={selectedText()}
        onInsert={onInsertLink}
      />
    </form>
  );
}
