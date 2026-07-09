'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { Input, Label, Textarea, cn } from '@email-platform/ui';
import { PenSquare, Reply, X } from 'lucide-react';
import { sendExternalMail } from '@app/lib/external-mail-actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

/**
 * Minimal plain-text composer for a linked external account (SYS-EXT-001): a trigger button that
 * opens a To/Cc/Subject/Body form posting to the `sendExternalMail` action, which relays through
 * THAT account's SMTP server (so the mail genuinely comes from the external address). The header
 * instance opens as an anchored popover; seeded with `initialTo`/`initialSubject` + `inline` it
 * doubles as the reply control, expanding in the message flow instead.
 */
export function ExternalCompose({
  accountId,
  accountEmail,
  initialTo = '',
  initialSubject = '',
  triggerLabel = 'Compose',
  inline = false,
}: {
  accountId: string;
  accountEmail: string;
  initialTo?: string;
  initialSubject?: string;
  triggerLabel?: string;
  /** Render the open form in the page flow (reply) instead of an anchored popover (header). */
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useFormState(sendExternalMail, EMPTY_RESULT);
  const formRef = useRef<HTMLFormElement>(null);
  const isReply = triggerLabel === 'Reply';
  const fieldId = (name: string) => `ext-${name}-${accountId}-${triggerLabel}`;

  // After a successful send, clear the message body but keep the form open showing "Sent."
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  const form = (
    <form
      ref={formRef}
      action={formAction}
      className={cn(
        'space-y-3 rounded-xl border border-border bg-card p-4 shadow-card',
        inline
          ? 'w-full max-w-xl'
          : 'absolute right-0 top-full z-20 mt-2 w-[min(34rem,calc(100vw-2rem))]',
      )}
      noValidate
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">
          {isReply ? 'Reply' : 'New message'}{' '}
          <span className="font-normal text-muted-foreground">from {accountEmail}</span>
        </p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close composer"
          className="flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <input type="hidden" name="accountId" value={accountId} />
      <div className="space-y-2">
        <Label htmlFor={fieldId('to')}>To</Label>
        <Input
          id={fieldId('to')}
          name="to"
          defaultValue={initialTo}
          placeholder="recipient@example.com, another@example.com"
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={fieldId('cc')}>Cc (optional)</Label>
        <Input id={fieldId('cc')} name="cc" />
      </div>
      <div className="space-y-2">
        <Label htmlFor={fieldId('subject')}>Subject</Label>
        <Input id={fieldId('subject')} name="subject" defaultValue={initialSubject} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={fieldId('body')}>Message</Label>
        <Textarea id={fieldId('body')} name="body" rows={6} />
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton>Send</SubmitButton>
        <FormStatus result={state} />
      </div>
    </form>
  );

  return (
    <div className={cn(!inline && 'relative')}>
      {(!open || !inline) && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isReply ? (
            <Reply className="size-3.5" aria-hidden="true" />
          ) : (
            <PenSquare className="size-3.5" aria-hidden="true" />
          )}
          {triggerLabel}
        </button>
      )}
      {open && form}
    </div>
  );
}
