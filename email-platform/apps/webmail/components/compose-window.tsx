'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Button, Input, Label, cn } from '@email-platform/ui';
import { ShieldCheck, Minus, X, Trash2 } from 'lucide-react';
import { sendMail, undoReply, type ReplyResult } from '@app/lib/mail-actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';
import { RichTextEditor } from '@app/components/rich-text-editor';
import { RecipientField } from '@app/components/recipient-field';
import { AttachmentChips } from '@app/components/attachment-chips';
import { useToast } from '@app/components/toast';
import type { ComposeInitial } from '@app/components/compose-context';

const fieldRow = 'flex items-center gap-3 border-b border-border px-4';
const fieldLabel = 'w-12 shrink-0 text-sm font-medium text-muted-foreground';
const bareInput =
  'h-10 flex-1 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0';

/**
 * The compose surface — a non-modal panel docked at the bottom-left (Notion/Gmail pattern). It is
 * controlled so it can live once at the shell level and persist across navigation. Non-modal means
 * the list/reading panes stay usable while composing; Esc closes; focus lands on the first field.
 */
export function ComposeWindow({
  open,
  onOpenChange,
  from = 'me@acme.com',
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  from?: string;
  initial?: ComposeInitial;
}) {
  const [state, formAction] = useFormState<ReplyResult, FormData>(sendMail, EMPTY_RESULT);
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const lastState = useRef(state);
  const router = useRouter();
  const { notify } = useToast();

  const ccVisible = showCc || Boolean(initial?.cc);
  const bccVisible = showBcc;

  // Inject the kept files (React state) into the submitted FormData before dispatching.
  const submit = (formData: FormData) => {
    for (const file of files) formData.append('attachments', file);
    return formAction(formData);
  };

  // On a fresh successful send: raise a "Message sent · Undo" toast, refresh, and close.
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
    onOpenChange(false);
  }, [state, onOpenChange, notify, router]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="New message"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onOpenChange(false);
        }
      }}
      className={cn(
        'animate-pane-in fixed inset-x-2 bottom-2 top-14 z-50 flex flex-col overflow-hidden rounded-lg border border-border bg-card shadow-float',
        'sm:inset-x-auto sm:right-3 sm:top-14 sm:w-[min(34rem,calc(100vw-1.5rem))]',
        minimized && 'sm:bottom-auto',
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
        <p className="text-[13px] font-semibold text-muted-foreground">New message</p>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label={minimized ? 'Expand composer' : 'Minimize composer'}
            onClick={() => setMinimized((m) => !m)}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Close composer"
            onClick={() => onOpenChange(false)}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {!minimized && (
        <form action={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col overflow-auto scrollbar-soft">
            <div className={fieldRow}>
              <span className={fieldLabel}>From</span>
              <span className="flex flex-1 items-center gap-2 py-2.5 text-sm font-medium">
                {from}
                <ShieldCheck
                  className="size-3.5 text-success"
                  aria-label="Verified sending address"
                />
              </span>
            </div>

            <div className={cn(fieldRow, 'items-start')}>
              <Label htmlFor="cw-to" className={cn(fieldLabel, 'pt-3')}>
                To
              </Label>
              <RecipientField
                name="to"
                label="To recipients"
                inputId="cw-to"
                initial={initial?.to}
                autoFocus
              />
              <div className="flex shrink-0 gap-1 pt-2 text-xs font-medium">
                {!ccVisible && (
                  <button
                    type="button"
                    onClick={() => setShowCc(true)}
                    className="rounded px-1.5 py-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Cc
                  </button>
                )}
                {!bccVisible && (
                  <button
                    type="button"
                    onClick={() => setShowBcc(true)}
                    className="rounded px-1.5 py-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Bcc
                  </button>
                )}
              </div>
            </div>

            {ccVisible && (
              <div className={cn(fieldRow, 'items-start')}>
                <Label htmlFor="cw-cc" className={cn(fieldLabel, 'pt-3')}>
                  Cc
                </Label>
                <RecipientField
                  name="cc"
                  label="Cc recipients"
                  inputId="cw-cc"
                  initial={initial?.cc}
                />
              </div>
            )}
            {bccVisible && (
              <div className={cn(fieldRow, 'items-start')}>
                <Label htmlFor="cw-bcc" className={cn(fieldLabel, 'pt-3')}>
                  Bcc
                </Label>
                <RecipientField name="bcc" label="Bcc recipients" inputId="cw-bcc" />
              </div>
            )}

            <div className={fieldRow}>
              <Label htmlFor="cw-subject" className={fieldLabel}>
                Subject
              </Label>
              <Input
                id="cw-subject"
                name="subject"
                defaultValue={initial?.subject}
                placeholder="Subject"
                className={bareInput}
              />
            </div>

            <div className="flex min-h-0 flex-1 flex-col px-4 py-3">
              <RichTextEditor
                name="body"
                ariaLabel="Message"
                minHeight="9rem"
                initialHtml={initial?.body}
              />
            </div>

            <div className="px-4 pb-2">
              <AttachmentChips files={files} onFilesChange={setFiles} />
            </div>

            <div className="px-4">
              <FormStatus result={state} />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5">
            <SubmitButton size="sm" className="rounded-md px-4">
              Send
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Discard draft"
              onClick={() => onOpenChange(false)}
              className="rounded-md text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
