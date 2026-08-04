'use client';

import { useCallback, useRef } from 'react';
import { useFormState } from 'react-dom';
import { Input, Label, RichTextEditor } from '@email-platform/ui';
import { updateWelcomeEmail } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

interface WelcomeEmailFormProps {
  /** Which organisation these settings belong to — rides along as a hidden field. */
  orgId: string;
  welcomeEnabled: boolean;
  /** Stored subject/body; '' means "platform default", so the defaults are pre-loaded instead. */
  welcomeSubject: string;
  welcomeTemplate: string;
  /** Platform defaults (from the server page — the client must not import identity-directory). */
  defaultSubject: string;
  defaultTemplate: string;
  /** Recognised {{variable}} keys, rendered as insert-buttons (same set as the signature). */
  variables: readonly string[];
}

/**
 * Per-organisation welcome email editor. The mail is sent automatically whenever a new mailbox is
 * created under one of this organisation's domains; subject + body accept the same {{variables}}
 * as the signature template, substituted with the NEW USER's identity at send time. The editor is
 * pre-loaded with the platform default so admins see exactly what goes out before customising.
 */
export function WelcomeEmailForm({
  orgId,
  welcomeEnabled,
  welcomeSubject,
  welcomeTemplate,
  defaultSubject,
  defaultTemplate,
  variables,
}: WelcomeEmailFormProps) {
  const [state, formAction] = useFormState(updateWelcomeEmail, EMPTY_RESULT);
  const containerRef = useRef<HTMLFormElement>(null);

  // Insert a literal placeholder token at the caret inside the editor (same mechanics as the
  // signature template form: focus, insertText, then a bubbling input so the mirror re-syncs).
  const insertToken = useCallback((token: string) => {
    const editor = containerRef.current?.querySelector<HTMLElement>('[contenteditable]');
    if (!editor) return;
    editor.focus();
    const inserted = document.execCommand('insertText', false, token);
    if (!inserted) {
      editor.append(token);
    }
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }, []);

  const initialHtml = welcomeTemplate || defaultTemplate;

  return (
    <form action={formAction} className="space-y-4" ref={containerRef} noValidate>
      <input type="hidden" name="orgId" value={orgId} />

      <label className="flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="welcomeEnabled"
          defaultChecked={welcomeEnabled}
          className="size-4 rounded border-input accent-primary"
        />
        Send a welcome email when a new user is created under this organisation&rsquo;s domains
      </label>

      <div className="space-y-2">
        <Label htmlFor={`welcome-subject-${orgId}`}>Subject</Label>
        <Input
          id={`welcome-subject-${orgId}`}
          name="welcomeSubject"
          defaultValue={welcomeSubject || defaultSubject}
          placeholder={defaultSubject}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {variables.map((variable) => {
          const token = `{{${variable}}}`;
          return (
            <button
              key={variable}
              type="button"
              onClick={() => insertToken(token)}
              className="rounded-lg border border-border bg-secondary/40 px-2.5 py-1 font-mono text-xs text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {token}
            </button>
          );
        })}
      </div>

      <p className="text-sm text-muted-foreground">
        Variables fill in the new user&rsquo;s details automatically when the mail is sent.
      </p>

      <RichTextEditor
        name="welcomeTemplate"
        ariaLabel="Welcome email body"
        placeholder="Hi {{name}}, your mailbox {{email}} is ready…"
        minHeight="9rem"
        imageUploadUrl="/api/images"
        {...(initialHtml ? { initialHtml } : {})}
      />

      <FormStatus result={state} />
      <SubmitButton>Save welcome email</SubmitButton>
    </form>
  );
}
