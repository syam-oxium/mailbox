'use client';

import { useRef } from 'react';
import {
  Attachment,
  AttachmentIcon,
  AttachmentContent,
  AttachmentName,
  AttachmentSize,
  AttachmentRemove,
} from '@email-platform/ui';
import { Paperclip, Image as ImageIcon, FileText } from 'lucide-react';
import { formatBytes } from '@app/lib/ui-helpers';

const SEND_LIMIT_BYTES = 25 * 1024 * 1024;
const encodedSize = (rawBytes: number): number => Math.ceil(rawBytes / 3) * 4;

/** True when the base64-encoded footprint of the files would exceed the 25 MB send cap. */
export function attachmentsOverLimit(files: File[]): boolean {
  return encodedSize(files.reduce((sum, f) => sum + f.size, 0)) > SEND_LIMIT_BYTES;
}

/**
 * Compose attachment tray (Doc-2 UI-COMP): an "Attach" trigger + a removable chip per file. The
 * parent owns the File[] (so removals are reflected in the submitted set) and injects them into the
 * form's FormData on submit. Enforces the 25 MB total cap client-side; the server re-checks.
 */
export function AttachmentChips({
  files,
  onFilesChange,
}: {
  files: File[];
  onFilesChange: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const add = (list: FileList | null) => {
    if (list && list.length) onFilesChange([...files, ...Array.from(list)]);
    if (inputRef.current) inputRef.current.value = ''; // allow re-selecting the same file
  };
  const remove = (index: number) => onFilesChange(files.filter((_, i) => i !== index));

  const over = attachmentsOverLimit(files);

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        aria-label="Attach files"
        title="Attach files"
        className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Paperclip className="size-4" aria-hidden="true" />
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => add(e.target.files)}
      />

      {files.length > 0 && (
        <ul aria-label="Attachments" className="grid gap-2 sm:grid-cols-2">
          {files.map((file, i) => {
            const isImage = file.type.startsWith('image/');
            return (
              <li key={`${file.name}-${i}`}>
                <Attachment variant="compact">
                  <AttachmentIcon>
                    {isImage ? <ImageIcon aria-hidden="true" /> : <FileText aria-hidden="true" />}
                  </AttachmentIcon>
                  <AttachmentContent>
                    <AttachmentName>{file.name}</AttachmentName>
                    <AttachmentSize>{formatBytes(file.size)}</AttachmentSize>
                  </AttachmentContent>
                  <AttachmentRemove
                    aria-label={`Remove ${file.name} (${formatBytes(file.size)})`}
                    onClick={() => remove(i)}
                  />
                </Attachment>
              </li>
            );
          })}
        </ul>
      )}

      {over && (
        <p role="alert" className="text-xs font-medium text-destructive">
          Attachments exceed the 25 MB limit — remove some to send.
        </p>
      )}
    </div>
  );
}
