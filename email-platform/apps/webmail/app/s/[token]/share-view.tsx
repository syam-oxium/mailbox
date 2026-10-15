import Link from 'next/link';
import { Button, LogoMark } from '@email-platform/ui';
import { formatBytes } from '@email-platform/drive/domain/quota';
import type { SharedEntry, SharedView } from '@email-platform/drive';
import {
  ChevronRight,
  Download,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Folder,
} from 'lucide-react';

interface ShareViewProps {
  token: string;
  view: SharedView;
}

function iconFor(entry: SharedEntry): typeof FileIcon {
  if (entry.kind === 'folder') return Folder;
  const type = entry.contentType;
  if (type.startsWith('image/')) return FileImage;
  if (type.startsWith('video/')) return FileVideo;
  if (type.startsWith('audio/')) return FileAudio;
  if (type.includes('zip') || type.includes('compressed') || type.includes('tar'))
    return FileArchive;
  if (type.includes('pdf') || type.startsWith('text/') || type.includes('document'))
    return FileText;
  return FileIcon;
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // Fixed locale: the same server/browser hydration trap as the signed-in Drive views.
  return d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * What a visitor holding a share link sees: a single file, or a read-only folder they can walk
 * down through. No app shell, no navigation into the rest of the product — this page is reached
 * without an account. Downloads go through /api/drive/share/<token>/<id>, which re-checks the
 * link (and its password grant) on every request; nothing here is trusted to have been checked.
 */
export function ShareView({ token, view }: ShareViewProps) {
  const { root, folder, entries, access, sharedBy, expiresAt } = view;
  const open = folder ?? root;
  const canDownload = access === 'download';
  const downloadHref = (id: string) => `/api/drive/share/${token}/${id}`;

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <LogoMark className="size-7" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{root.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              Shared by {sharedBy}
              {expiresAt ? ` · link expires ${formatWhen(expiresAt)}` : ''}
              {canDownload ? '' : ' · view only'}
            </p>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        {root.kind === 'file' ? (
          <div className="rounded-2xl border border-border bg-card p-6 text-center shadow-soft">
            <FileCard entry={root} />
            {canDownload ? (
              <Button asChild className="mt-4">
                <a href={downloadHref(root.id)}>
                  <Download className="mr-1.5 size-4" aria-hidden="true" />
                  Download
                </a>
              </Button>
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">
                The person who shared this turned downloads off.
              </p>
            )}
          </div>
        ) : (
          <>
            <nav
              aria-label="Folder path"
              className="flex min-w-0 flex-wrap items-center gap-1 text-sm"
            >
              {view.breadcrumb.map((crumb, i) => (
                <span key={crumb.id} className="flex min-w-0 items-center gap-1">
                  {i > 0 && (
                    <ChevronRight
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                  <Link
                    href={i === 0 ? `/s/${token}` : `/s/${token}?folder=${crumb.id}`}
                    className="truncate rounded px-1.5 py-0.5 hover:bg-accent"
                  >
                    {crumb.name}
                  </Link>
                </span>
              ))}
            </nav>

            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
              {entries.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  This folder is empty.
                </p>
              ) : (
                <ul className="divide-y divide-border/60">
                  {entries.map((entry) => {
                    const Icon = iconFor(entry);
                    return (
                      <li
                        key={entry.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={
                              entry.kind === 'folder'
                                ? 'size-4 shrink-0 text-primary'
                                : 'size-4 shrink-0 text-muted-foreground'
                            }
                            aria-hidden="true"
                          />
                          {entry.kind === 'folder' ? (
                            <Link
                              href={`/s/${token}?folder=${entry.id}`}
                              className="truncate font-medium hover:underline"
                            >
                              {entry.name}
                            </Link>
                          ) : (
                            <span className="truncate">{entry.name}</span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-3 text-muted-foreground">
                          <span className="hidden sm:inline">
                            {entry.kind === 'file' ? formatBytes(entry.sizeBytes) : '—'}
                          </span>
                          <span className="hidden md:inline">{formatWhen(entry.updatedAt)}</span>
                          {entry.kind === 'file' && canDownload && (
                            <Button asChild size="sm" variant="ghost" className="size-8 p-0">
                              <a
                                href={downloadHref(entry.id)}
                                aria-label={`Download ${entry.name}`}
                              >
                                <Download className="size-4" aria-hidden="true" />
                              </a>
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <p className="text-center text-xs text-muted-foreground">
              Viewing “{open.name}” — shared read-only.
            </p>
          </>
        )}
      </main>
    </div>
  );
}

function FileCard({ entry }: { entry: SharedEntry }) {
  const Icon = iconFor(entry);
  return (
    <div className="space-y-1">
      <Icon className="mx-auto size-10 text-muted-foreground" aria-hidden="true" />
      <p className="truncate text-base font-medium">{entry.name}</p>
      <p className="text-sm text-muted-foreground">
        {formatBytes(entry.sizeBytes)} · updated {formatWhen(entry.updatedAt)}
      </p>
    </div>
  );
}
