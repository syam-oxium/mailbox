import { Download, ExternalLink, FileText, Image as ImageIcon, Paperclip } from 'lucide-react';
import type { MessageAttachmentView } from '@app/lib/attachment-view';
import { formatBytes } from '@app/lib/ui-helpers';

function displayName(a: MessageAttachmentView): string {
  return a.filename.trim() || 'Unnamed attachment';
}

function meta(a: MessageAttachmentView): string {
  return `${displayName(a)} (${a.contentType}, ${formatBytes(a.size)})`;
}

const KIND_ICON: Record<MessageAttachmentView['kind'], typeof FileText> = {
  image: ImageIcon,
  pdf: FileText,
  file: FileText,
};

const actionBtn =
  'flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function AttachmentChip({ a }: { a: MessageAttachmentView }) {
  const Icon = KIND_ICON[a.kind];
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5">
      <span className="grid size-7 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p
          className="max-w-[11rem] truncate text-xs font-medium text-foreground"
          title={a.filename}
        >
          {displayName(a)}
        </p>
        <p className="text-[11px] text-muted-foreground">{formatBytes(a.size)}</p>
      </div>
      <div className="flex shrink-0 items-center">
        <a
          href={a.url}
          target="_blank"
          rel="noopener noreferrer"
          className={actionBtn}
          aria-label={`View ${meta(a)}`}
          title="View"
        >
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
        <a
          href={a.downloadUrl}
          download={a.filename}
          className={actionBtn}
          aria-label={`Download ${meta(a)}`}
          title="Download"
        >
          <Download className="size-3.5" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

/**
 * Reading-pane attachment tray (Doc-2 UI-THREAD-002). A compact, icon-only strip DOCKED at the
 * bottom of the mail-view container so real attachments stay reachable no matter how long the body
 * is. Inline/signature images are excluded upstream (they render in the body, not here). Each chip
 * exposes View (open in a new tab) and Download; every control names the file + type + size for
 * assistive tech. Bytes are served by the hardened /api/attachments route.
 */
export function ThreadAttachmentBar({ items }: { items: MessageAttachmentView[] }) {
  if (items.length === 0) return null;
  return (
    <section
      aria-label={`Attachments (${items.length})`}
      className="shrink-0 border-t border-border bg-background/95 px-4 py-2.5 backdrop-blur md:px-8"
    >
      <div className="mx-auto flex max-w-3xl items-center gap-3">
        <h3 className="flex shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <Paperclip className="size-3.5" aria-hidden="true" />
          <span aria-hidden="true">{items.length}</span>
        </h3>
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-soft">
          {items.map((a) => (
            <AttachmentChip key={a.id} a={a} />
          ))}
        </div>
      </div>
    </section>
  );
}
