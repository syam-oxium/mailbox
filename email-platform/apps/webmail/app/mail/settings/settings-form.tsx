'use client';

import { useFormState } from 'react-dom';
import { Input, Label, Textarea } from '@email-platform/ui';
import { updateSettings } from '@app/lib/mail-actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';
import { RichTextEditor } from '@app/components/rich-text-editor';

interface Props {
  signatureHtml: string;
  theme: string;
  keyboardShortcuts: boolean;
  vacationEnabled: boolean;
  vacationSubject: string;
  vacationMessage: string;
}

const checkbox =
  'size-4 rounded border-input accent-[hsl(var(--primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function SettingsForm(props: Props) {
  const [state, formAction] = useFormState(updateSettings, EMPTY_RESULT);
  return (
    <form action={formAction} className="space-y-6" noValidate>
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Signature</legend>
        <p className="text-sm text-muted-foreground">
          Format your signature — headings, lists, links, and styling — appended to messages you
          send.
        </p>
        <RichTextEditor
          name="signature"
          ariaLabel="Email signature"
          placeholder="Best regards, Your name"
          minHeight="7rem"
          initialHtml={props.signatureHtml}
        />
      </fieldset>

      <fieldset className="space-y-3 border-t border-border pt-6">
        <legend className="text-sm font-semibold">Appearance</legend>
        <div className="space-y-2">
          <Label htmlFor="theme">Theme</Label>
          <select
            id="theme"
            name="theme"
            defaultValue={props.theme}
            className="flex h-11 w-full max-w-xs rounded-[12px] border border-input bg-card px-3 text-sm shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
        <label
          htmlFor="shortcuts"
          className="flex items-center gap-3 rounded-lg bg-secondary/50 px-3 py-2.5 text-sm"
        >
          <input
            id="shortcuts"
            name="shortcuts"
            type="checkbox"
            defaultChecked={props.keyboardShortcuts}
            className={checkbox}
          />
          Enable keyboard shortcuts
        </label>
      </fieldset>

      <fieldset className="space-y-3 border-t border-border pt-6">
        <legend className="text-sm font-semibold">Vacation responder</legend>
        <label
          htmlFor="vacationEnabled"
          className="flex items-center gap-3 rounded-lg bg-secondary/50 px-3 py-2.5 text-sm"
        >
          <input
            id="vacationEnabled"
            name="vacationEnabled"
            type="checkbox"
            defaultChecked={props.vacationEnabled}
            className={checkbox}
          />
          Send automatic replies while away
        </label>
        <div className="space-y-2">
          <Label htmlFor="vacationSubject">Subject</Label>
          <Input id="vacationSubject" name="vacationSubject" defaultValue={props.vacationSubject} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="vacationMessage">Message</Label>
          <Textarea
            id="vacationMessage"
            name="vacationMessage"
            rows={3}
            defaultValue={props.vacationMessage}
          />
        </div>
      </fieldset>

      <div className="flex items-center gap-3 border-t border-border pt-6">
        <SubmitButton className="px-6">Save settings</SubmitButton>
        <FormStatus result={state} />
      </div>
    </form>
  );
}
