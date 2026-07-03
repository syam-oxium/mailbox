'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { useRouter } from 'next/navigation';
import { cn } from '@email-platform/ui';
import { Reply as ReplyIcon, Forward as ForwardIcon, X } from 'lucide-react';
import { submitReply, undoReply, type ReplyResult } from '@app/lib/mail-actions';
import { SubmitButton, FormStatus } from '@app/components/form';
import { RichTextEditor } from '@app/components/rich-text-editor';
import { AttachmentChips } from '@app/components/attachment-chips';
import { useToast } from '@app/components/toast';
import { displayName } from '@app/lib/ui-helpers';

const EMPTY: ReplyResult = { ok: false };

export interface InlineReplyProps {
  /** Message being replied to / forwarded from (anchors the thread + recipients). */
  messageId: string;
  mode: 'reply' | 'forward';
  /** Subject already prefixed with Re:/Fwd:. */
  subject: string;
  /** Prefilled recipient (the sender, for replies). Empty for forwards. */
  defaultTo: string;
  /** Quoted original body, for forwards. */
  initialBody?: string;
  onClose: () => void;
}

const bareInput =
  'h-8 flex-1 border-0 bg-transparent px-0 text-sm shadow-none outline-none placeholder:text-muted-foreground focus-visible:ring-0';

/**
 * Notion-style inline reply/forward composer, docked at the bottom of the conversation. Non-modal:
 * the thread stays readable above it. On send it files the message into the same thread (appears
 * inline immediately) and raises a "Message sent · Undo" toast; Undo recalls it.
 */
export function InlineReply({
  messageId,
  mode,
  subject,
  defaultTo,
  initialBody,
  onClose,
}: InlineReplyProps) {
  const [state, formAction] = useFormState(submitReply, EMPTY);
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const router = useRouter();
  const { notify } = useToast();
  const lastState = useRef(state);
  const editorKey = useRef(`${mode}-${messageId}`);

  const submit = (formData: FormData) => {
    for (const file of files) formData.append('attachments', file);
    return formAction(formData);
  };

  // On a fresh successful send: toast (with undo), refresh the thread, close the composer.
  useEffect(() => {
    if (state === lastState.current) return;
    lastState.current = state;
    if (!state.ok) return;
    setFiles([]);
    const sentId = state.sentId;
    notify({
      message: 'Message sent',
      tone: 'success',
      durationMs: 8000,
      onUndo: sentId
        ? () => {
            void undoReply(sentId).then(() => router.refresh());
          }
        : undefined,
    });
    router.refresh();
    onClose();
  }, [state, notify, router, onClose]);

  const Icon = mode === 'reply' ? ReplyIcon : ForwardIcon;

  return (
    <form
      action={submit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="rounded-2xl border border-border bg-card shadow-float"
      aria-label={mode === 'reply' ? 'Reply' : 'Forward'}
    >
      <input type="hidden" name="messageId" value={messageId} />
      <input type="hidden" name="subject" value={subject} />

      {/* Recipient row */}
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        {mode === 'reply' ? (
          <>
            <span className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-sm font-medium">
              {displayName(defaultTo)}
            </span>
            <input type="hidden" name="to" value={defaultTo} />
          </>
        ) : (
          <>
            <label htmlFor="fwd-to" className="sr-only">
              To
            </label>
            <input
              id="fwd-to"
              name="to"
              type="text"
              autoFocus
              placeholder="To"
              defaultValue={defaultTo}
              className={bareInput}
            />
          </>
        )}
        <div className="ml-auto flex items-center gap-1 text-xs font-medium text-muted-foreground">
          {!showCc && (
            <button
              type="button"
              onClick={() => setShowCc(true)}
              className="rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground"
            >
              Cc
            </button>
          )}
          {!showBcc && (
            <button
              type="button"
              onClick={() => setShowBcc(true)}
              className="rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground"
            >
              Bcc
            </button>
          )}
          <button
            type="button"
            aria-label="Discard"
            title="Discard"
            onClick={onClose}
            className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {showCc && (
        <div className="flex items-center gap-2 border-b border-border px-4">
          <span className="w-8 shrink-0 text-sm text-muted-foreground">Cc</span>
          <input name="cc" type="text" placeholder="name@example.com" className={bareInput} />
        </div>
      )}
      {showBcc && (
        <div className="flex items-center gap-2 border-b border-border px-4">
          <span className="w-8 shrink-0 text-sm text-muted-foreground">Bcc</span>
          <input name="bcc" type="text" placeholder="name@example.com" className={bareInput} />
        </div>
      )}

      {/* Body */}
      <div className="p-2">
        <RichTextEditor
          key={editorKey.current}
          name="body"
          ariaLabel="Message body"
          placeholder="Write your reply…"
          minHeight="7rem"
          {...(initialBody ? { initialHtml: initialBody } : {})}
          className="rounded-xl border-none shadow-none"
        />
      </div>

      <div className="px-4 pb-2">
        <AttachmentChips files={files} onFilesChange={setFiles} />
      </div>

      {!state.ok && state.message && (
        <div className="px-4 pb-2">
          <FormStatus result={state} />
        </div>
      )}

      {/* Action bar */}
      <div className="flex items-center justify-between gap-2 px-4 pb-3">
        <SubmitButton className="rounded-lg px-5">Send</SubmitButton>
        <button
          type="button"
          onClick={onClose}
          className={cn(
            'rounded-lg px-3 py-1.5 text-sm text-muted-foreground',
            'hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
