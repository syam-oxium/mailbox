'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Progress,
  cn,
} from '@email-platform/ui';
import { formatBytes } from '@email-platform/drive/domain/quota';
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
  FolderInput,
  FolderPlus,
  MoreVertical,
  Pencil,
  RotateCcw,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DriveCrumbVM, DriveEntryVM, DriveUsageVM, FolderOptionVM } from './drive-vm';
import { ShareDialog } from './share-dialog';
import {
  createDriveFolder,
  deleteDriveNodeForever,
  emptyDriveTrash,
  moveDriveNode,
  renameDriveNode,
  restoreDriveNode,
  trashDriveNode,
} from './actions';

interface DriveViewProps {
  mode: 'browse' | 'trash';
  folderId: string | null;
  entries: DriveEntryVM[];
  breadcrumb: DriveCrumbVM[];
  usage: DriveUsageVM;
  folderOptions: FolderOptionVM[];
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // Fixed locale: rendered during SSR too — a server/browser locale mismatch is a hydration error.
  return d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' });
}

function iconFor(entry: DriveEntryVM): typeof FileIcon {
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

type DialogState =
  | { kind: 'none' }
  | { kind: 'new-folder' }
  | { kind: 'rename'; entry: DriveEntryVM }
  | { kind: 'move'; entry: DriveEntryVM }
  | { kind: 'share'; entry: DriveEntryVM };

/**
 * Google Drive-style listing: toolbar (upload / new folder), the org storage meter, breadcrumbs
 * and a folders-first table with per-row actions. The same component renders the trash (restore /
 * delete forever) — `mode` picks the toolbar and row menus. Mutations go through server actions;
 * uploads stream through /api/drive/upload so quota errors surface with the server's message.
 */
export function DriveView({
  mode,
  folderId,
  entries,
  breadcrumb,
  usage,
  folderOptions,
}: DriveViewProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dialog, setDialog] = useState<DialogState>({ kind: 'none' });
  const [nameDraft, setNameDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const pct = usage.quotaBytes > 0 ? Math.min(100, (usage.usedBytes / usage.quotaBytes) * 100) : 0;

  const act = (fn: () => Promise<{ ok: boolean; message?: string }>) => {
    setBusy(true);
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) setError(result.message ?? 'Something went wrong.');
      setBusy(false);
      setDialog({ kind: 'none' });
      router.refresh();
    });
  };

  const uploadFiles = async (files: FileList) => {
    setError(null);
    for (const file of Array.from(files)) {
      setUploading(file.name);
      try {
        const form = new FormData();
        form.set('file', file);
        if (folderId) form.set('parentId', folderId);
        const res = await fetch('/api/drive/upload', { method: 'POST', body: form });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          setError(body?.error ?? `Upload of “${file.name}” failed.`);
          break;
        }
      } catch {
        setError(`Upload of “${file.name}” failed — check your connection and try again.`);
        break;
      }
    }
    setUploading(null);
    if (fileRef.current) fileRef.current.value = '';
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {/* Storage meter: the signed-in user's organisation share of the server pool. */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium">
            {formatBytes(usage.usedBytes)} of {formatBytes(usage.quotaBytes)} used
          </span>
          <span className="text-muted-foreground">
            Your organisation&apos;s share of the {formatBytes(usage.poolBytes)} server pool
          </span>
        </div>
        <Progress value={pct} className="mt-2 h-2" aria-label="Storage used" />
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="flex items-start justify-between gap-3">
            <span>{error}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setError(null)}>
              <X className="size-4" aria-hidden="true" />
            </button>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Breadcrumbs */}
        <nav aria-label="Folder path" className="flex min-w-0 items-center gap-1 text-sm">
          <Link
            href="/mail/drive"
            className={cn(
              'shrink-0 rounded px-1.5 py-0.5 hover:bg-accent',
              mode === 'browse' && breadcrumb.length === 0 && 'font-medium',
            )}
          >
            My Drive
          </Link>
          {mode === 'trash' ? (
            <>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="px-1.5 py-0.5 font-medium">Trash</span>
            </>
          ) : (
            breadcrumb.map((crumb, i) => (
              <span key={crumb.id} className="flex min-w-0 items-center gap-1">
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <Link
                  href={`/mail/drive/folder/${crumb.id}`}
                  className={cn(
                    'truncate rounded px-1.5 py-0.5 hover:bg-accent',
                    i === breadcrumb.length - 1 && 'font-medium',
                  )}
                >
                  {crumb.name}
                </Link>
              </span>
            ))
          )}
        </nav>

        <div className="flex items-center gap-2">
          {mode === 'browse' ? (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setNameDraft('');
                  setDialog({ kind: 'new-folder' });
                }}
              >
                <FolderPlus className="mr-1.5 size-4" aria-hidden="true" />
                New folder
              </Button>
              <Button size="sm" onClick={() => fileRef.current?.click()} disabled={!!uploading}>
                <Upload className="mr-1.5 size-4" aria-hidden="true" />
                {uploading ? `Uploading ${uploading}…` : 'Upload'}
              </Button>
              <input
                ref={fileRef}
                type="file"
                multiple
                hidden
                onChange={(e) => e.target.files?.length && uploadFiles(e.target.files)}
              />
              <Button size="sm" variant="ghost" asChild>
                <Link href="/mail/drive/trash">
                  <Trash2 className="mr-1.5 size-4" aria-hidden="true" />
                  Trash
                </Link>
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={busy || entries.length === 0}
              onClick={() => act(() => emptyDriveTrash())}
            >
              <Trash2 className="mr-1.5 size-4" aria-hidden="true" />
              Empty trash
            </Button>
          )}
        </div>
      </div>

      {/* Listing */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        {entries.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            {mode === 'trash'
              ? 'Trash is empty.'
              : 'Nothing here yet — upload a file or create a folder.'}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="hidden w-28 px-4 py-2.5 font-medium sm:table-cell">Size</th>
                <th className="hidden w-36 px-4 py-2.5 font-medium md:table-cell">
                  {mode === 'trash' ? 'Trashed' : 'Modified'}
                </th>
                <th className="w-12 px-2 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const Icon = iconFor(entry);
                return (
                  <tr
                    key={entry.id}
                    className="border-b border-border/60 last:border-0 hover:bg-accent/40"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={cn(
                            'size-4 shrink-0',
                            entry.kind === 'folder' ? 'text-primary' : 'text-muted-foreground',
                          )}
                          aria-hidden="true"
                        />
                        {mode === 'browse' && entry.kind === 'folder' ? (
                          <Link
                            href={`/mail/drive/folder/${entry.id}`}
                            className="truncate font-medium hover:underline"
                          >
                            {entry.name}
                          </Link>
                        ) : mode === 'browse' && entry.kind === 'file' ? (
                          <a
                            href={`/api/drive/${entry.id}`}
                            className="truncate hover:underline"
                            title={`Download ${entry.name}`}
                          >
                            {entry.name}
                          </a>
                        ) : (
                          <span className="truncate">{entry.name}</span>
                        )}
                      </div>
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">
                      {entry.kind === 'file' ? formatBytes(entry.sizeBytes) : '—'}
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">
                      {formatWhen(
                        mode === 'trash' ? (entry.trashedAt ?? entry.updatedAt) : entry.updatedAt,
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="size-8 p-0"
                            aria-label={`Actions for ${entry.name}`}
                          >
                            <MoreVertical className="size-4" aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {mode === 'browse' ? (
                            <>
                              {entry.kind === 'file' && (
                                <DropdownMenuItem asChild>
                                  <a href={`/api/drive/${entry.id}`}>
                                    <Download className="mr-2 size-4" aria-hidden="true" />
                                    Download
                                  </a>
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                onSelect={() => {
                                  setNameDraft(entry.name);
                                  setDialog({ kind: 'rename', entry });
                                }}
                              >
                                <Pencil className="mr-2 size-4" aria-hidden="true" />
                                Rename
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => setDialog({ kind: 'move', entry })}>
                                <FolderInput className="mr-2 size-4" aria-hidden="true" />
                                Move to…
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => setDialog({ kind: 'share', entry })}
                              >
                                <Share2 className="mr-2 size-4" aria-hidden="true" />
                                Share link…
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onSelect={() => act(() => trashDriveNode(entry.id))}
                              >
                                <Trash2 className="mr-2 size-4" aria-hidden="true" />
                                Move to trash
                              </DropdownMenuItem>
                            </>
                          ) : (
                            <>
                              <DropdownMenuItem
                                onSelect={() => act(() => restoreDriveNode(entry.id))}
                              >
                                <RotateCcw className="mr-2 size-4" aria-hidden="true" />
                                Restore
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onSelect={() => act(() => deleteDriveNodeForever(entry.id))}
                              >
                                <Trash2 className="mr-2 size-4" aria-hidden="true" />
                                Delete forever
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* New folder / rename dialog */}
      <Dialog
        open={dialog.kind === 'new-folder' || dialog.kind === 'rename'}
        onOpenChange={(open) => !open && setDialog({ kind: 'none' })}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{dialog.kind === 'rename' ? 'Rename' : 'New folder'}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (dialog.kind === 'rename') {
                act(() => renameDriveNode(dialog.entry.id, nameDraft));
              } else {
                act(() => createDriveFolder(folderId, nameDraft));
              }
            }}
          >
            <Input
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder={dialog.kind === 'rename' ? 'New name' : 'Folder name'}
              aria-label="Name"
            />
            <DialogFooter className="mt-4">
              <Button type="button" variant="outline" onClick={() => setDialog({ kind: 'none' })}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || nameDraft.trim() === ''}>
                {dialog.kind === 'rename' ? 'Rename' : 'Create'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Move dialog */}
      <Dialog
        open={dialog.kind === 'move'}
        onOpenChange={(open) => !open && setDialog({ kind: 'none' })}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Move {dialog.kind === 'move' ? `“${dialog.entry.name}”` : ''}</DialogTitle>
          </DialogHeader>
          <div className="max-h-72 space-y-1 overflow-auto">
            <Button
              variant="ghost"
              className="w-full justify-start"
              disabled={busy}
              onClick={() =>
                dialog.kind === 'move' && act(() => moveDriveNode(dialog.entry.id, null))
              }
            >
              <Folder className="mr-2 size-4 text-primary" aria-hidden="true" />
              My Drive
            </Button>
            {folderOptions
              .filter((o) => dialog.kind !== 'move' || o.id !== dialog.entry.id)
              .map((option) => (
                <Button
                  key={option.id}
                  variant="ghost"
                  className="w-full justify-start"
                  disabled={busy}
                  onClick={() =>
                    dialog.kind === 'move' && act(() => moveDriveNode(dialog.entry.id, option.id))
                  }
                >
                  <Folder className="mr-2 size-4 text-primary" aria-hidden="true" />
                  <span className="truncate">{option.label}</span>
                </Button>
              ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Link sharing */}
      <ShareDialog
        entry={dialog.kind === 'share' ? dialog.entry : null}
        onClose={() => setDialog({ kind: 'none' })}
      />
    </div>
  );
}
