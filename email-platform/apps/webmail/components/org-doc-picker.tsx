'use client';

import {
  Attachment,
  AttachmentIcon,
  AttachmentContent,
  AttachmentName,
  AttachmentSize,
  AttachmentRemove,
} from '@email-platform/ui';
import { Popover, PopoverTrigger, PopoverContent } from '@email-platform/ui/popover';
import { Building2, FileText, Check } from 'lucide-react';
import { formatBytes } from '@app/lib/ui-helpers';
import type { OrgDocSummary } from '@app/lib/identity';

/**
 * Compose "Attach company document" control (Doc-2 UI-COMP): a popover listing the org's shared
 * documents (uploaded by the admin console) plus a removable chip per selected doc. The parent owns
 * the selected-id set; on submit the ids are written to a hidden `orgDocIds` field and the server
 * hydrates each into a real attachment from the identity store. Renders nothing when there are no
 * documents to offer.
 */
export function OrgDocPicker({
  documents,
  selectedIds,
  onSelectedChange,
}: {
  documents: OrgDocSummary[];
  selectedIds: string[];
  onSelectedChange: (ids: string[]) => void;
}) {
  if (documents.length === 0) return null;

  const toggle = (id: string) =>
    onSelectedChange(
      selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id],
    );
  const remove = (id: string) => onSelectedChange(selectedIds.filter((x) => x !== id));

  const selectedDocs = selectedIds
    .map((id) => documents.find((d) => d.id === id))
    .filter((d): d is OrgDocSummary => d !== undefined);

  return (
    <div className="space-y-2">
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Attach company document"
            title="Attach company document"
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Building2 className="size-4" aria-hidden="true" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-1">
          <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">Company documents</p>
          <ul aria-label="Company documents" className="max-h-64 overflow-auto scrollbar-soft">
            {documents.map((doc) => {
              const checked = selectedIds.includes(doc.id);
              return (
                <li key={doc.id}>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={checked}
                    onClick={() => toggle(doc.id)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <FileText
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{doc.filename}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        {formatBytes(doc.size)}
                      </span>
                    </span>
                    {checked && (
                      <Check className="size-4 shrink-0 text-success" aria-hidden="true" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </PopoverContent>
      </Popover>

      <input type="hidden" name="orgDocIds" value={selectedIds.join(',')} />

      {selectedDocs.length > 0 && (
        <ul aria-label="Attached company documents" className="grid gap-2 sm:grid-cols-2">
          {selectedDocs.map((doc) => (
            <li key={doc.id}>
              <Attachment variant="compact">
                <AttachmentIcon>
                  <FileText aria-hidden="true" />
                </AttachmentIcon>
                <AttachmentContent>
                  <AttachmentName>{doc.filename}</AttachmentName>
                  <AttachmentSize>{formatBytes(doc.size)}</AttachmentSize>
                </AttachmentContent>
                <AttachmentRemove
                  aria-label={`Remove ${doc.filename} (${formatBytes(doc.size)})`}
                  onClick={() => remove(doc.id)}
                />
              </Attachment>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
