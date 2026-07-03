'use client';

import { useRef } from 'react';
import { useFormState } from 'react-dom';
import { Avatar, AvatarFallback, Textarea, cn } from '@email-platform/ui';
import { Reply } from 'lucide-react';
import { sendMail } from '@app/lib/mail-actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';
import { avatarClass, initials } from '@app/lib/ui-helpers';

/**
 * Inline reply at the foot of the reading pane (Doc-2 UI-PRIN-007: reduce time-to-respond).
 * Reuses the sendMail server action; the recipient + subject are prefilled from the thread.
 */
export function QuickReply({ to, subject, me }: { to: string; subject: string; me: string }) {
  const [state, formAction] = useFormState(sendMail, EMPTY_RESULT);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={formRef}
      action={formAction}
      className="rounded-2xl border border-border bg-card p-3 shadow-card"
      noValidate
    >
      <input type="hidden" name="to" value={to} />
      <input type="hidden" name="subject" value={subject} />
      <div className="flex items-start gap-3">
        <Avatar className="mt-0.5 size-8 shrink-0">
          <AvatarFallback className={cn('text-[11px] font-semibold', avatarClass(me))}>
            {initials(me)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Reply className="size-3.5" aria-hidden="true" />
            <span>
              Reply to <span className="font-medium text-foreground">{to}</span>
            </span>
          </div>
          <label htmlFor="quick-reply-body" className="sr-only">
            Reply message
          </label>
          <Textarea
            id="quick-reply-body"
            name="body"
            rows={3}
            placeholder="Write a reply…"
            className="resize-none border-0 bg-secondary/50 focus-visible:bg-card"
          />
          <div className="flex items-center justify-between gap-3">
            <FormStatus result={state} />
            <SubmitButton size="sm" className="ml-auto">
              Send reply
            </SubmitButton>
          </div>
        </div>
      </div>
    </form>
  );
}
