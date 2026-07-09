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
import { ArrowUp, Calendar, Loader2, Mic, Paperclip, Plus, Type, X } from 'lucide-react';
import { FormattingToolbar } from './formatting-toolbar';
import { LinkDialog } from './link-dialog';
import { AttachMenu } from './attach-menu';
import { EventComposeModal } from './event-compose-modal';
import { VoiceRecorderBar } from './voice-recorder-bar';
import { useAttachmentUploads } from './use-attachment-uploads';
import { voiceRecordingSupported } from './use-voice-recorder';
import { formatDuration } from './attachment-format';
import { applyInlineMark, applyLink, type FieldState, type InlineMark } from './composer-format';
import type { ComposerProps } from './types';

/**
 * The chat message composer: a themed "prompt-box" with a WhatsApp-style attach menu (§ chat-attachments
 * plan) + voice-note recorder alongside the formatting toolbar and morphing send button. Picked files and
 * recorded voice notes upload to `/api/chats/attachments` (scoped to `conversationId`) and appear as draft
 * chips above the textarea; on send their signed refs ride in `onSend`'s `opts.attachments`. An empty body
 * is allowed when at least one attachment is attached.
 *
 * Contract: Enter sends, Shift+Enter newlines, `disabled` disables, body clears on submit, `onInput`
 * drives the typing indicator. Formatting marks emit `{ format: 'markdown' }`.
 */
export function Composer({
  placeholder,
  disabled = false,
  conversationId,
  enableAttachments = true,
  onSend,
  onInput,
}: ComposerProps) {
  const [body, setBody] = useState('');
  const [showToolbar, setShowToolbar] = useState(true);
  const [linkOpen, setLinkOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceOk, setVoiceOk] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fieldId = useId();
  const uploads = useAttachmentUploads(conversationId);

  // Feature-detect the mic on the client only (avoids a hydration mismatch — server renders it off).
  useEffect(() => setVoiceOk(voiceRecordingSupported()), []);

  const isEmpty = body.trim() === '';
  const canSend = (!isEmpty || uploads.hasReady) && !uploads.uploading && !disabled;
  const didFormat = useRef(false);

  const submit = () => {
    if (disabled || uploads.uploading) return;
    const trimmed = body.trim();
    const refs = uploads.toRefs();
    if (!trimmed && refs.length === 0) return;
    const formatted = trimmed !== '' && (didFormat.current || hasChatMarkdown(trimmed));
    setBody('');
    didFormat.current = false;
    uploads.clear();
    // Preserve the legacy contract: a plain text send passes `undefined` (not an empty opts object).
    const hasOpts = formatted || refs.length > 0;
    onSend(
      trimmed,
      hasOpts
        ? {
            ...(formatted ? { format: 'markdown' as const } : {}),
            ...(refs.length > 0 ? { attachments: refs } : {}),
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
        <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm focus-within:ring-2 focus-within:ring-ring">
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
                      ) : d.kind === 'event' ? (
                        <Calendar className="size-4" aria-hidden="true" />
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
            }}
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
                      onComposeEvent={() => setEventOpen(true)}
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

      <EventComposeModal
        open={eventOpen}
        onOpenChange={setEventOpen}
        conversationId={conversationId}
        onCreated={(payload) => uploads.addEvent(payload)}
      />
    </form>
  );
}
