'use client';

import { useEffect, useId, useRef, useState } from 'react';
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
import { ArrowUp, CalendarPlus, Loader2, Mic, Paperclip, Plus, Type, X } from 'lucide-react';
import { FormattingToolbar } from './formatting-toolbar';
import { LinkDialog } from './link-dialog';
import { AttachMenu } from './attach-menu';
import { VoiceRecorderBar } from './voice-recorder-bar';
import { useAttachmentUploads } from './use-attachment-uploads';
import { voiceRecordingSupported } from './use-voice-recorder';
import { formatDuration } from './attachment-format';
import { applyInlineMark, applyLink, type FieldState, type InlineMark } from './composer-format';
import {
  applySlashCommand,
  detectSlashToken,
  filterSlashCommands,
  removeSlashToken,
  type SlashCommand,
  type SlashToken,
} from './slash-commands';
import { SlashMenu } from './slash-menu';
import { CalendarMentionPopover, type CalendarMentionPick } from './calendar-mention';
import {
  applyMention,
  detectMentionToken,
  filterMentionPeople,
  type MentionPerson,
  type MentionToken,
} from './mentions';
import { MentionMenu } from './mention-menu';
import { fromDateAndTime } from '../../calendar/event-datetime';
import { parseDateInput, toDateInputParts } from '../../calendar/time-format';
import type { CalendarMentionRef, ComposerProps } from './types';

/**
 * The chat message composer: a themed "prompt-box" with a WhatsApp-style attach menu (§ chat-attachments
 * plan) + voice-note recorder alongside the formatting toolbar and morphing send button. Picked files and
 * recorded voice notes upload to `/api/chats/attachments` (scoped to `conversationId`) and appear as draft
 * chips above the textarea; on send their signed refs ride in `onSend`'s `opts.attachments`. An empty body
 * is allowed when at least one attachment is attached.
 *
 * Contract: Enter sends, Shift+Enter newlines, `disabled` disables, body clears on submit, `onInput`
 * drives the typing indicator. Formatting marks emit `{ format: 'markdown' }`.
 *
 * Typing "/" at the start of a line (or after a space) opens the Notion-style command menu: block
 * formats (headings, lists, quote, divider, code) rewrite the draft as markdown, and "Calendar
 * date" opens a date picker whose pick inserts a `📅` label inline and attaches a machine-readable
 * ref that rides in `onSend`'s `opts.calendarMention` (the server turns it into a calendar event +
 * email reminder). While the menu is open, Enter/Tab select and Escape dismisses — never sends.
 *
 * Typing "@" (line start or after a space) opens the WhatsApp-style people menu over
 * `mentionPeople` — the conversation's members for a private channel / DM, the workspace roster for
 * a public channel. Picking inserts `@email `, which the send path resolves into a real mention.
 */
export function Composer({
  placeholder,
  disabled = false,
  conversationId,
  enableAttachments = true,
  enableCalendarMention = true,
  mentionPeople = [],
  onSend,
  onInput,
}: ComposerProps) {
  const [body, setBody] = useState('');
  const [showToolbar, setShowToolbar] = useState(true);
  const [linkOpen, setLinkOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceOk, setVoiceOk] = useState(false);
  const [slash, setSlash] = useState<SlashToken | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [mention, setMention] = useState<MentionToken | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [calOpen, setCalOpen] = useState(false);
  const [calMention, setCalMention] = useState<CalendarMentionPick | null>(null);
  // Escape dismisses each menu for the CURRENT token only; typing a new "/" or "@" re-opens it.
  const slashDismissedAt = useRef<number | null>(null);
  const mentionDismissedAt = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fieldId = useId();
  const uploads = useAttachmentUploads(conversationId);

  // Feature-detect the mic on the client only (avoids a hydration mismatch — server renders it off).
  useEffect(() => setVoiceOk(voiceRecordingSupported()), []);

  const isEmpty = body.trim() === '';
  const canSend = (!isEmpty || uploads.hasReady) && !uploads.uploading && !disabled;
  const didFormat = useRef(false);

  /**
   * Build the machine-readable ref for a picked date at SUBMIT time, in the browser's timezone
   * (same authority as the event editor's `fromDateAndTime`). Timed mentions run 30 minutes; all-day
   * mentions span local midnight to the NEXT local midnight (computed via calendar math, DST-safe).
   */
  const toCalendarMentionRef = (pick: CalendarMentionPick): CalendarMentionRef => {
    if (pick.time) {
      const startIso = fromDateAndTime(pick.date, pick.time);
      const endIso = new Date(new Date(startIso).getTime() + 30 * 60 * 1000).toISOString();
      return { startIso, endIso, allDay: false, label: pick.label };
    }
    const parts = parseDateInput(pick.date);
    const next = parts
      ? new Date(parts.year, parts.month - 1, parts.day + 1)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);
    const nextDay = toDateInputParts(next.getFullYear(), next.getMonth() + 1, next.getDate());
    return {
      startIso: fromDateAndTime(pick.date, '00:00'),
      endIso: fromDateAndTime(nextDay, '00:00'),
      allDay: true,
      label: pick.label,
    };
  };

  const submit = () => {
    if (disabled || uploads.uploading) return;
    const trimmed = body.trim();
    const refs = uploads.toRefs();
    if (!trimmed && refs.length === 0) return;
    const formatted = trimmed !== '' && (didFormat.current || hasChatMarkdown(trimmed));
    const mention = calMention ? toCalendarMentionRef(calMention) : null;
    setBody('');
    didFormat.current = false;
    uploads.clear();
    setCalMention(null);
    setSlash(null);
    setMention(null);
    // Preserve the legacy contract: a plain text send passes `undefined` (not an empty opts object).
    const hasOpts = formatted || refs.length > 0 || mention !== null;
    onSend(
      trimmed,
      hasOpts
        ? {
            ...(formatted ? { format: 'markdown' as const } : {}),
            ...(refs.length > 0 ? { attachments: refs } : {}),
            ...(mention ? { calendarMention: mention } : {}),
          }
        : undefined,
    );
  };

  /** Set the hidden input's filter imperatively (state would lag the click) and open the OS picker. */
  const openPicker = (accept: string, opts?: { multiple?: boolean; capture?: boolean }) => {
    const el = fileInputRef.current;
    if (!el) return;
    el.accept = accept;
    el.multiple = opts?.multiple ?? false;
    if (opts?.capture) el.setAttribute('capture', 'environment');
    else el.removeAttribute('capture');
    el.value = '';
    el.click();
  };

  const onVoiceComplete = (voice: {
    blob: Blob;
    contentType: string;
    durationMs: number;
    waveform: number[];
  }) => {
    const ext = voice.contentType.includes('mp4')
      ? 'm4a'
      : voice.contentType.includes('ogg')
        ? 'ogg'
        : 'webm';
    uploads.addBlob(voice.blob, `voice-note.${ext}`, {
      kind: 'voice',
      durationMs: voice.durationMs,
      waveform: voice.waveform,
    });
    setRecording(false);
  };

  const readField = (): FieldState => {
    const el = textareaRef.current;
    if (!el) return { value: body, selectionStart: body.length, selectionEnd: body.length };
    return {
      value: el.value,
      selectionStart: el.selectionStart ?? el.value.length,
      selectionEnd: el.selectionEnd ?? el.value.length,
    };
  };

  const commitField = (next: FieldState) => {
    setBody(next.value);
    if (next.value.trim()) onInput?.();
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.selectionStart, next.selectionEnd);
      syncTokens({
        value: el.value,
        selectionStart: next.selectionStart,
        selectionEnd: next.selectionEnd,
      });
    });
  };

  /** Re-derive the "/" and "@" tokens from the current field; opens/closes/filters both menus. */
  const syncTokens = (state: FieldState) => {
    const token = detectSlashToken(state);
    if (!token) slashDismissedAt.current = null;
    setSlash(token && slashDismissedAt.current === token.start ? null : token);
    setSlashIndex(0);

    const at = mentionPeople.length > 0 ? detectMentionToken(state) : null;
    if (!at) mentionDismissedAt.current = null;
    setMention(at && mentionDismissedAt.current === at.start ? null : at);
    setMentionIndex(0);
  };

  const slashCommands = slash
    ? filterSlashCommands(slash.query, { includeCalendar: enableCalendarMention })
    : [];
  const slashOpen = slash !== null && slashCommands.length > 0 && !disabled;

  const mentionCandidates = mention ? filterMentionPeople(mentionPeople, mention.query) : [];
  const mentionOpen = !slashOpen && mention !== null && mentionCandidates.length > 0 && !disabled;

  /** Replace the "@" token with the picked person's `@email ` mention. */
  const runMention = (person: MentionPerson) => {
    if (!mention) return;
    commitField(applyMention(readField(), mention, person));
    setMention(null);
  };

  /** Run a menu command: block commands rewrite the draft; "calendar" opens the date picker. */
  const runSlashCommand = (command: SlashCommand) => {
    if (!slash) return;
    const field = readField();
    if (command.id === 'calendar') {
      commitField(removeSlashToken(field, slash));
      setSlash(null);
      setCalOpen(true);
      return;
    }
    didFormat.current = true;
    commitField(applySlashCommand(field, command.id, slash));
    setSlash(null);
  };

  /** Insert the picked date's `📅` label at the caret and attach the mention to the draft. */
  const onCalendarPick = (pick: CalendarMentionPick) => {
    const { value, selectionStart, selectionEnd } = readField();
    const before = value.slice(0, selectionStart);
    const insert = `${before && !/\s$/.test(before) ? ' ' : ''}📅 ${pick.label}`;
    const caret = selectionStart + insert.length;
    commitField({
      value: before + insert + value.slice(selectionEnd),
      selectionStart: caret,
      selectionEnd: caret,
    });
    setCalMention(pick);
    setCalOpen(false);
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
    // While the "/" menu is open it owns the keyboard: navigation and selection never send.
    if (slashOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        setSlashIndex((i) => (i + delta + slashCommands.length) % slashCommands.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        runSlashCommand(slashCommands[slashIndex] ?? slashCommands[0]!);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        slashDismissedAt.current = slash?.start ?? null;
        setSlash(null);
        return;
      }
    }
    // The "@" people menu owns the keyboard the same way (only one menu is ever open).
    if (mentionOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        setMentionIndex((i) => (i + delta + mentionCandidates.length) % mentionCandidates.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        runMention(mentionCandidates[mentionIndex] ?? mentionCandidates[0]!);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        mentionDismissedAt.current = mention?.start ?? null;
        setMention(null);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
      return;
    }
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
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) uploads.addFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {recording ? (
        <VoiceRecorderBar onCancel={() => setRecording(false)} onComplete={onVoiceComplete} />
      ) : (
        <div className="relative flex flex-col gap-2 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm focus-within:ring-2 focus-within:ring-ring">
          {slashOpen && (
            <SlashMenu
              commands={slashCommands}
              activeIndex={slashIndex}
              onHover={setSlashIndex}
              onSelect={runSlashCommand}
            />
          )}
          {mentionOpen && (
            <MentionMenu
              people={mentionCandidates}
              activeIndex={mentionIndex}
              onHover={setMentionIndex}
              onSelect={runMention}
            />
          )}
          {calOpen && (
            <CalendarMentionPopover onPick={onCalendarPick} onClose={() => setCalOpen(false)} />
          )}

          {calMention && (
            <div className="flex flex-wrap gap-2">
              <div className="relative flex items-center gap-2 rounded-lg border border-border bg-background/60 p-1.5 pr-7">
                <span className="flex size-10 items-center justify-center rounded bg-primary/10 text-primary">
                  <CalendarPlus className="size-4" aria-hidden="true" />
                </span>
                <span className="max-w-[14rem] text-xs">
                  <span className="block truncate text-foreground">📅 {calMention.label}</span>
                  <span className="block text-muted-foreground">
                    Adds to calendar · email reminder
                  </span>
                </span>
                <button
                  type="button"
                  aria-label="Remove calendar date"
                  onClick={() => setCalMention(null)}
                  className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {uploads.drafts.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {uploads.drafts.map((d) => (
                <div
                  key={d.localId}
                  className={cn(
                    'group relative flex items-center gap-2 rounded-lg border border-border bg-background/60 p-1.5 pr-7',
                    d.status === 'error' && 'border-destructive/50',
                  )}
                >
                  {d.previewUrl ? (
                    <img
                      src={d.previewUrl}
                      alt={d.filename}
                      className="size-10 rounded object-cover"
                    />
                  ) : (
                    <span className="flex size-10 items-center justify-center rounded bg-sidebar-accent text-muted-foreground">
                      {d.kind === 'voice' || d.kind === 'audio' ? (
                        <Mic className="size-4" aria-hidden="true" />
                      ) : (
                        <Paperclip className="size-4" aria-hidden="true" />
                      )}
                    </span>
                  )}
                  <span className="max-w-[8rem] text-xs">
                    <span className="block truncate text-foreground">
                      {d.kind === 'voice' ? 'Voice note' : d.filename}
                    </span>
                    <span className="block text-muted-foreground">
                      {d.status === 'error'
                        ? (d.error ?? 'Failed')
                        : d.kind === 'voice'
                          ? formatDuration(d.durationMs)
                          : d.status === 'uploading'
                            ? 'Uploading…'
                            : 'Ready'}
                    </span>
                  </span>
                  {d.status === 'uploading' && (
                    <Loader2
                      className="size-3.5 animate-spin text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${d.filename}`}
                    onClick={() => uploads.removeDraft(d.localId)}
                    className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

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
              if (!e.target.value.trim()) didFormat.current = false;
              if (e.target.value.trim()) onInput?.();
              syncTokens({
                value: e.target.value,
                selectionStart: e.target.selectionStart ?? e.target.value.length,
                selectionEnd: e.target.selectionEnd ?? e.target.value.length,
              });
            }}
            // Caret moves (clicks, arrow keys) re-evaluate the "/" and "@" tokens with the caret.
            onSelect={() => syncTokens(readField())}
            onKeyDown={onKeyDown}
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1">
              {/* Attach menu trigger (paperclip/plus). */}
              {enableAttachments && (
                <div className="relative">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Attach"
                        aria-expanded={menuOpen}
                        disabled={disabled}
                        className="size-8 shrink-0 rounded-full text-muted-foreground"
                        onClick={() => setMenuOpen((o) => !o)}
                      >
                        <Plus className="size-4" aria-hidden="true" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Attach</TooltipContent>
                  </Tooltip>
                  {menuOpen && (
                    <AttachMenu
                      voiceAvailable={voiceOk}
                      onClose={() => setMenuOpen(false)}
                      onPickFiles={openPicker}
                      onRecordVoice={() => setRecording(true)}
                    />
                  )}
                </div>
              )}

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
                <TooltipContent>
                  {showToolbar ? 'Hide formatting' : 'Show formatting'}
                </TooltipContent>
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

            <motion.div
              animate={{ scale: canSend ? 1 : 0.92 }}
              transition={{ type: 'spring', stiffness: 500, damping: 26 }}
            >
              <Button
                type="submit"
                size="icon"
                aria-label="Send"
                disabled={!canSend}
                className={cn(
                  'size-8 shrink-0 rounded-full bg-primary text-primary-foreground',
                  'hover:bg-primary/90',
                )}
              >
                {uploads.uploading ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowUp className="size-4" aria-hidden="true" />
                )}
              </Button>
            </motion.div>
          </div>
        </div>
      )}

      <LinkDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        initialText={selectedText()}
        onInsert={onInsertLink}
      />
    </form>
  );
}
