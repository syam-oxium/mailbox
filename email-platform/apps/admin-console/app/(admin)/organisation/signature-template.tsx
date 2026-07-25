'use client';

import { useCallback, useRef } from 'react';
import { useFormState } from 'react-dom';
import { RichTextEditor } from '@email-platform/ui';
import { updateOrg } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

interface SignatureTemplateProps {
  /** Which organisation this template belongs to — rides along as a hidden field. */
  orgId: string;
  /** Current organisation name — carried alongside the template so the save action never wipes it. */
  name: string;
  /** Current organisation website — carried through the same save so it survives a template edit. */
  website: string;
  /** The stored template HTML (with {{placeholders}}), pre-loaded into the editor. */
  signatureTemplate: string;
  /**
   * The recognised template variable keys (e.g. name/email/designation/organization/website). Passed
   * from the server page — the client bundle must NOT import the identity-directory service index
   * (it drags Node file adapters into the browser build), so the single source of truth stays there.
   */
  variables: readonly string[];
}

/**
 * Company signature template editor (org identity). The admin authors ONE signature body containing
 * {{placeholders}} — each user's concrete signature is produced by substituting their own identity at
 * send time. Insert-buttons drop the literal token at the caret inside the shared RichTextEditor; the
 * body is mirrored into a hidden input and persisted through the updateOrg server action.
 *
 * `imageUploadUrl` is wired to /api/images, so the device-upload button appears: chosen files POST to
 * that route, land in the shared blob store, and come back as /api/images/<id> URLs the outbound path
 * inlines as cid on send. Name + website ride along as hidden inputs so saving a template never clears
 * the other org fields.
 */
export function SignatureTemplate({
  orgId,
  name,
  website,
  signatureTemplate,
  variables,
}: SignatureTemplateProps) {
  const [state, formAction] = useFormState(updateOrg, EMPTY_RESULT);
  const containerRef = useRef<HTMLFormElement>(null);

  // Insert a literal placeholder token (e.g. "{{name}}") at the caret inside the editor. We focus the
  // contentEditable surface, run insertText, then dispatch a bubbling `input` event so the editor's
  // hidden-input mirror re-syncs (its onInput handler reads innerHTML back out).
  const insertToken = useCallback((token: string) => {
    const editor = containerRef.current?.querySelector<HTMLElement>('[contenteditable]');
    if (!editor) return;
    editor.focus();
    const inserted = document.execCommand('insertText', false, token);
    if (!inserted) {
      // execCommand unsupported/failed (older engines) — append the token as a fallback.
      editor.append(token);
    }
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }, []);

  return (
    <form action={formAction} className="space-y-4" ref={containerRef} noValidate>
      {/* Name + website travel with the template so updateOrg never wipes the other org fields. */}
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="website" value={website} />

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
        Variables fill in each user&rsquo;s details automatically. Anyone missing that detail simply
        leaves the field blank.
      </p>

      <RichTextEditor
        name="signatureTemplate"
        ariaLabel="Company signature template"
        placeholder="Best regards, {{name}} — {{designation}}, {{organization}}"
        minHeight="9rem"
        imageUploadUrl="/api/images"
        {...(signatureTemplate ? { initialHtml: signatureTemplate } : {})}
      />

      <FormStatus result={state} />
      <SubmitButton>Save signature</SubmitButton>
    </form>
  );
}
