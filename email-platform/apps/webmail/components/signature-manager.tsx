'use client';

import { useEffect, useState } from 'react';
import { useFormState } from 'react-dom';
import { Button, Input, Label, RichTextEditor } from '@email-platform/ui';
import { Pencil, Trash2, Star, Plus, X, Building2 } from 'lucide-react';
import {
  createSignature,
  updateSignature,
  deleteSignature,
  setDefaultSignature,
} from '@app/lib/mail-actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';
import { COMPANY_SIGNATURE_ID, defaultSignatureSelection } from '@app/lib/signature-options';

/** A managed signature as passed from the server (mirrors the domain `Signature`). */
export interface SignatureView {
  id: string;
  name: string;
  html: string;
  fromAddresses: string[];
}

interface Props {
  signatures: SignatureView[];
  defaultSignatureId: string | null;
  /**
   * The org-wide signature template rendered for this user (same HTML the composer seeds); empty or
   * absent when the organization has no template. Shown read-only — it's managed on the org profile.
   */
  companySignatureHtml?: string;
}

const checkbox =
  'size-4 rounded border-input accent-[hsl(var(--primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Manage multiple email signatures (SYS-MBX-007) — patterned on FolderManager. Lists existing
 * signatures with set-default / edit / delete, and an inline editor to create or update one (name,
 * rich-text body, associated from-addresses). All persistence flows through server actions, which
 * sanitize the HTML and revalidate the settings page.
 */
export function SignatureManager({
  signatures,
  defaultSignatureId,
  companySignatureHtml = '',
}: Props) {
  // `null` = the create form is closed; a string id (or '') = editing that signature ('' = new).
  const [editing, setEditing] = useState<SignatureView | 'new' | null>(null);

  // Mirror the composer's precedence (personal default → company → none) so the badge here matches
  // what a new compose actually seeds.
  const companyIsDefault =
    defaultSignatureSelection({ signatures, defaultSignatureId, companySignatureHtml }) ===
    COMPANY_SIGNATURE_ID;

  return (
    <div className="space-y-4">
      {companySignatureHtml && (
        <div className="rounded-lg border border-border bg-secondary/40 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Building2 className="size-4 text-muted-foreground" aria-hidden="true" />
            <span className="text-sm font-medium">Company signature</span>
            {companyIsDefault && (
              <span className="inline-flex items-center gap-1 rounded-full bg-highlight/40 px-2 py-0.5 text-[11px] font-medium text-highlight-foreground">
                <Star className="size-3" aria-hidden="true" /> Default for new messages
              </span>
            )}
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              Managed by your organization
            </span>
          </div>
          <div
            className="mt-2 max-h-48 overflow-y-auto rounded-md border border-border bg-background px-3 py-2 text-sm [&_img]:max-w-full"
            // Rendered server-side from the org profile's template — the same HTML the composer
            // already seeds into the editor.
            dangerouslySetInnerHTML={{ __html: companySignatureHtml }}
          />
          <p className="mt-2 text-xs text-muted-foreground">
            Set on your organization&rsquo;s profile, so it can&rsquo;t be edited here. It&rsquo;s
            added to new messages unless you make a personal signature your default.
          </p>
        </div>
      )}

      {signatures.length === 0 && editing === null && (
        <div className="rounded-xl border border-dashed border-border bg-secondary/30 px-4 py-6 text-center">
          <p className="text-sm font-medium">
            {companySignatureHtml ? 'No personal signatures yet' : 'No signatures yet'}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {companySignatureHtml
              ? 'Create one to use instead of the company signature on new messages.'
              : 'Add a signature and it will be appended to new messages you send.'}
          </p>
          <Button type="button" className="mt-4" onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden="true" /> Create your first signature
          </Button>
        </div>
      )}

      <ul className="space-y-2">
        {signatures.length === 0
          ? null
          : signatures.map((sig) => (
              <li
                key={sig.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-border bg-secondary/40 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{sig.name}</span>
                    {sig.id === defaultSignatureId && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-highlight/40 px-2 py-0.5 text-[11px] font-medium text-highlight-foreground">
                        <Star className="size-3" aria-hidden="true" /> Default
                      </span>
                    )}
                  </div>
                  {sig.fromAddresses.length > 0 && (
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {sig.fromAddresses.join(', ')}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {sig.id !== defaultSignatureId && (
                    <button
                      type="button"
                      aria-label={`Set “${sig.name}” as default`}
                      onClick={() => void setDefaultSignature(sig.id)}
                      className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Star className="size-4" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Edit signature ${sig.name}`}
                    onClick={() => setEditing(sig)}
                    className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete signature ${sig.name}`}
                    onClick={() => void deleteSignature(sig.id)}
                    className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
      </ul>

      {editing === null ? (
        signatures.length > 0 && (
          <Button type="button" variant="outline" onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden="true" /> Add signature
          </Button>
        )
      ) : (
        <SignatureEditor
          key={editing === 'new' ? 'new' : editing.id}
          existing={editing === 'new' ? null : editing}
          onDone={() => setEditing(null)}
        />
      )}
    </div>
  );
}

/** Inline create/update form. Uses the matching server action and closes on success. */
function SignatureEditor({
  existing,
  onDone,
}: {
  existing: SignatureView | null;
  onDone: () => void;
}) {
  const action = existing ? updateSignature : createSignature;
  const [state, formAction] = useFormState(action, EMPTY_RESULT);

  // Close the editor once the action reports success (list re-renders from the revalidated page).
  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  return (
    <form action={formAction} className="space-y-3 rounded-xl border border-border p-3" noValidate>
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{existing ? 'Edit signature' : 'New signature'}</p>
        <button
          type="button"
          aria-label="Cancel"
          onClick={onDone}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      {existing && <input type="hidden" name="id" value={existing.id} />}

      <div className="space-y-1.5">
        <Label htmlFor="sig-name">Name</Label>
        <Input
          id="sig-name"
          name="name"
          defaultValue={existing?.name ?? ''}
          placeholder="e.g. Work"
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="sig-from">From addresses (comma-separated)</Label>
        <Input
          id="sig-from"
          name="fromAddresses"
          defaultValue={existing?.fromAddresses.join(', ') ?? ''}
          placeholder="you@acme.com, sales@acme.com"
        />
      </div>

      <div className="space-y-1.5">
        <span className="block text-sm font-medium">Signature</span>
        <RichTextEditor
          name="html"
          ariaLabel="Signature body"
          placeholder="Best regards, Your name"
          minHeight="7rem"
          {...(existing?.html ? { initialHtml: existing.html } : {})}
          imageUploadUrl="/api/images"
        />
      </div>

      {!existing && (
        <label htmlFor="sig-default" className="flex items-center gap-2 text-sm">
          <input id="sig-default" name="makeDefault" type="checkbox" className={checkbox} />
          Make this my default signature
        </label>
      )}

      <div className="flex items-center gap-3">
        <SubmitButton className="px-5">{existing ? 'Save changes' : 'Save signature'}</SubmitButton>
        <FormStatus result={state} />
      </div>
    </form>
  );
}
