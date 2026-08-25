'use client';

import { useEffect, useRef } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { Button, Textarea } from '@email-platform/ui';
import { SendHorizonal } from 'lucide-react';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { sendReplyAction } from '../actions';

function SendButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="icon" disabled={disabled || pending} aria-label="Send reply">
      <SendHorizonal className="size-4" aria-hidden="true" />
    </Button>
  );
}

/**
 * The reply box. Disabled outside Meta's 24-hour service window (a free-form send would be rejected
 * by Meta anyway), with the reason spelled out rather than a dead input.
 */
export function Composer({
  conversationId,
  disabled,
  notice,
}: {
  conversationId: string;
  disabled: boolean;
  notice: string | null;
}) {
  const [state, formAction] = useFormState(sendReplyAction, EMPTY_RESULT);
  const form = useRef<HTMLFormElement>(null);

  // Clear the box only once the send actually succeeded — a failed send keeps the text to retry.
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);

  return (
    <div className="border-t border-border p-3">
      {notice && <p className="mb-2 text-xs text-muted-foreground">{notice}</p>}
      {!state.ok && state.message && (
        <p role="alert" className="mb-2 text-xs text-destructive">
          {state.message}
        </p>
      )}
      <form ref={form} action={formAction} className="flex items-end gap-2">
        <input type="hidden" name="conversationId" value={conversationId} />
        <Textarea
          name="text"
          rows={2}
          disabled={disabled}
          placeholder={
            disabled ? 'Replies are unavailable for this conversation' : 'Write a reply…'
          }
          aria-label="Reply"
          className="min-h-[2.5rem] resize-none"
          onKeyDown={(event) => {
            // Enter sends, Shift+Enter breaks the line — the convention in every chat client.
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <SendButton disabled={disabled} />
      </form>
    </div>
  );
}
