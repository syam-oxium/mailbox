import { Download, ExternalLink, FileText, Paperclip } from 'lucide-react';
import type { MessageAttachmentView } from '@app/lib/attachment-view';
import { formatBytes } from '@app/lib/ui-helpers';

const linkBtn =
  'inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function displayName(a: MessageAttachmentView): string {
  return a.filename.trim() || 'Unnamed attachment';
}

function meta(a: MessageAttachmentView): string {
  return `${displayName(a)} (${a.contentType}, ${formatBytes(a.size)})`;
}

/**
 * Reading-pane attachment section (Doc-2 UI-THREAD-002): images preview inline, PDFs render in a
 * viewer, everything else is a file card. Every view/download control names the file + type + size
 * so it is unambiguous to assistive tech. Bytes are served by the hardened /api/attachments route.
 */
export function MessageAttachments({ items }: { items: MessageAttachmentView[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-label={`Attachments (${items.length})`} className="mt-5 space-y-3">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Paperclip className="size-3.5" aria-hidden="true" />
        Attachments ({items.length})
      </h3>

      <ul className="space-y-3">
        {items.map((a) => (
          <li key={a.id} className="rounded-xl border border-border p-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="min-w-0 truncate text-sm font-medium">{displayName(a)}</p>
              <div className="flex shrink-0 items-center gap-1.5">
                <a
                  href={a.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkBtn}
                  aria-label={`View ${meta(a)}`}
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  View
                </a>
                <a
                  href={a.downloadUrl}
                  download={a.filename}
                  className={linkBtn}
                  aria-label={`Download ${meta(a)}`}
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  Download
                </a>
              </div>
            </div>

            {a.kind === 'image' && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={a.url}
                alt={displayName(a)}
                loading="lazy"
                decoding="async"
                className="max-h-80 max-w-full rounded-lg border border-border object-contain"
              />
            )}

            {a.kind === 'pdf' && (
              <object
                data={a.url}
                type="application/pdf"
                aria-label={displayName(a)}
                className="h-[600px] w-full rounded-lg border border-border"
              >
                <a href={a.url} target="_blank" rel="noopener noreferrer" className={linkBtn}>
                  Open PDF
                </a>
              </object>
            )}

            {a.kind === 'file' && (
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-secondary">
                  <FileText className="size-4" aria-hidden="true" />
                </span>
                <span>{formatBytes(a.size)}</span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
