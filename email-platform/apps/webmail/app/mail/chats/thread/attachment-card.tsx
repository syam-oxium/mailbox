'use client';

import { Download, FileArchive, FileText, File as FileIcon, FileSpreadsheet } from 'lucide-react';
import type { AttachmentVM } from './types';
import { formatBytes } from './attachment-format';

/**
 * Generic file attachment card (§ chat-attachments-whatsapp-plan C3): a content-type icon, the filename,
 * a human size, and a download link (the serve URL with `?download=1`, which the route forces to an
 * attachment disposition). Used for `kind:'file'` and as the fallback for any unknown kind.
 */

function iconFor(contentType: string): typeof FileIcon {
  if (contentType === 'application/pdf' || contentType.startsWith('text/')) return FileText;
  if (contentType === 'application/zip') return FileArchive;
  if (contentType.includes('spreadsheet') || contentType.includes('excel')) return FileSpreadsheet;
  return FileIcon;
}

export function AttachmentCard({ attachment }: { attachment: AttachmentVM }) {
  const Icon = iconFor(attachment.contentType);
  return (
    <a
      href={attachment.downloadUrl}
      download={attachment.filename}
      className="flex max-w-sm items-center gap-3 rounded-xl border border-border bg-background/60 p-2.5 transition-colors hover:bg-accent"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent text-muted-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">
          {attachment.filename}
        </span>
        <span className="block text-xs text-muted-foreground">{formatBytes(attachment.size)}</span>
      </span>
      <Download className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </a>
  );
}
