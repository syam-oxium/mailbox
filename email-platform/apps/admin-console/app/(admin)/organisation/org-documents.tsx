'use client';

import { useRef } from 'react';
import { useFormState } from 'react-dom';
import { FileText, Trash2, Upload } from 'lucide-react';
import { deleteOrgDocument, uploadOrgDocument } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

/** A company document as passed from the server (mirrors the domain `OrgDocument` metadata). */
export interface OrgDocumentView {
  id: string;
  filename: string;
  sizeBytes: number;
}

interface Props {
  /** Which organisation these documents belong to — rides along on upload and delete. */
  orgId: string;
  documents: OrgDocumentView[];
}

/** Human-readable byte size (B / KB / MB) for a document row. */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * List of uploaded company documents with per-row delete, plus an upload control. Persistence flows
 * through server actions (uploadOrgDocument / deleteOrgDocument), which revalidate this page.
 */
export function OrgDocuments({ orgId, documents }: Props) {
  const [state, formAction] = useFormState(uploadOrgDocument, EMPTY_RESULT);
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-4">
      {documents.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-secondary/30 px-4 py-6 text-center text-sm text-muted-foreground">
          No company documents uploaded yet.
        </p>
      ) : (
        <ul className="space-y-2">
          {documents.map((doc) => (
            <li
              key={doc.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/40 px-3 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{doc.filename}</p>
                  <p className="text-xs text-muted-foreground">{formatBytes(doc.sizeBytes)}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label={`Delete ${doc.filename}`}
                onClick={() => void deleteOrgDocument(orgId, doc.id)}
                className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        action={formAction}
        className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"
        noValidate
      >
        <input type="hidden" name="orgId" value={orgId} />
        <label htmlFor="org-file" className="sr-only">
          Document to upload
        </label>
        <input
          ref={fileInput}
          id="org-file"
          name="file"
          type="file"
          className="flex-1 text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground hover:file:bg-accent"
          required
        />
        <SubmitButton size="sm">
          <Upload className="size-4" aria-hidden="true" /> Upload
        </SubmitButton>
      </form>
      <FormStatus result={state} />
    </div>
  );
}
