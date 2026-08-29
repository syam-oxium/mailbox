'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  cn,
} from '@email-platform/ui';
import { formatBytes } from '@email-platform/drive/domain/quota';
import { Download, FolderOpen, MoreVertical, RotateCcw, SearchX, Trash2, X } from 'lucide-react';
import { Highlight } from '@app/components/highlight';
import { DriveSearchBar } from './drive-search-bar';
import { searchHref, type DriveSearchFilters } from './drive-search-filters';
import { formatWhen, iconFor } from './drive-formatting';
import type { DriveSearchVM } from './drive-vm';
import { deleteDriveNodeForever, restoreDriveNode, trashDriveNode } from './actions';

interface DriveSearchViewProps {
  filters: DriveSearchFilters;
  /** Human labels for the active filters, shown as clearable chips. */
  chips: { key: 'type' | 'when' | 'place'; label: string }[];
  results: DriveSearchVM;
  folderName?: string;
}

/**
 * Drive search results: every hit with the folder it lives in, the query highlighted in the name,
 * and the row actions that make sense where it was found (live items can be opened, downloaded or
 * trashed; trashed items can be restored or deleted forever). The search itself runs on the server
 * — this renders what came back and lets the user narrow it further.
 */
export function DriveSearchView({ filters, chips, results, folderName }: DriveSearchViewProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  const act = (fn: () => Promise<{ ok: boolean; message?: string }>) => {
    setBusy(true);
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) setError(result.message ?? 'Something went wrong.');
      setBusy(false);
      router.refresh();
    });
  };

  const clearChip = (key: 'type' | 'when' | 'place') => {
    router.push(
      searchHref({
        ...filters,
        type: key === 'type' ? 'any' : filters.type,
        when: key === 'when' ? 'any' : filters.when,
        within: key === 'place' ? null : filters.within,
        trash: key === 'place' ? false : filters.trash,
      }),
    );
  };

  const empty = results.entries.length === 0;
  const searched = filters.q.trim() !== '' || chips.length > 0;

  return (
    <div className="space-y-4">
      <DriveSearchBar filters={filters} folderId={filters.within} folderName={folderName} />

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

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {!searched
            ? 'Type a name to search your Drive.'
            : `${results.total} result${results.total === 1 ? '' : 's'}${
                filters.q.trim() ? ` for “${filters.q.trim()}”` : ''
              }${results.truncated ? ` — showing the first ${results.entries.length}` : ''}`}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <Badge key={chip.key} variant="secondary" className="gap-1 pr-1">
              {chip.label}
              <button
                type="button"
                aria-label={`Remove filter ${chip.label}`}
                className="rounded-full p-0.5 hover:bg-background/60"
                onClick={() => clearChip(chip.key)}
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </Badge>
          ))}
          <Button size="sm" variant="ghost" asChild>
            <Link href="/mail/drive">Back to My Drive</Link>
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        {empty ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center">
            <SearchX className="size-6 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {searched
                ? 'No files or folders match this search. Try fewer words, or clear a filter.'
                : 'Search by name, or narrow with type:pdf, ext:docx, larger:10mb, after:2026-01-01.'}
            </p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Location</th>
                <th className="hidden w-28 px-4 py-2.5 font-medium sm:table-cell">Size</th>
                <th className="hidden w-36 px-4 py-2.5 font-medium md:table-cell">Modified</th>
                <th className="w-12 px-2 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {results.entries.map((entry) => {
                const Icon = iconFor(entry);
                const locationHref = entry.locationId
                  ? `/mail/drive/folder/${entry.locationId}`
                  : '/mail/drive';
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
                        {entry.inTrash ? (
                          <span className="truncate">
                            <Highlight text={entry.name} query={filters.q} />
                          </span>
                        ) : entry.kind === 'folder' ? (
                          <Link
                            href={`/mail/drive/folder/${entry.id}`}
                            className="truncate font-medium hover:underline"
                          >
                            <Highlight text={entry.name} query={filters.q} />
                          </Link>
                        ) : (
                          <a
                            href={`/api/drive/${entry.id}`}
                            className="truncate hover:underline"
                            title={`Download ${entry.name}`}
                          >
                            <Highlight text={entry.name} query={filters.q} />
                          </a>
                        )}
                      </div>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground lg:hidden">
                        {entry.locationLabel}
                      </span>
                    </td>
                    <td className="hidden max-w-[16rem] px-4 py-2.5 lg:table-cell">
                      {entry.inTrash ? (
                        <span className="truncate text-muted-foreground">
                          {entry.locationLabel}
                        </span>
                      ) : (
                        <Link
                          href={locationHref}
                          title={entry.locationLabel}
                          className="flex min-w-0 items-center gap-1.5 text-muted-foreground hover:underline"
                        >
                          <FolderOpen className="size-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{entry.locationLabel}</span>
                        </Link>
                      )}
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">
                      {entry.kind === 'file' ? formatBytes(entry.sizeBytes) : '—'}
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">
                      {formatWhen(entry.updatedAt)}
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
                          {entry.kind === 'file' && (
                            <DropdownMenuItem asChild>
                              <a href={`/api/drive/${entry.id}`}>
                                <Download className="mr-2 size-4" aria-hidden="true" />
                                Download
                              </a>
                            </DropdownMenuItem>
                          )}
                          {entry.inTrash ? (
                            entry.trashedAt !== null && (
                              <>
                                <DropdownMenuItem
                                  disabled={busy}
                                  onSelect={() => act(() => restoreDriveNode(entry.id))}
                                >
                                  <RotateCcw className="mr-2 size-4" aria-hidden="true" />
                                  Restore
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-destructive focus:text-destructive"
                                  disabled={busy}
                                  onSelect={() => act(() => deleteDriveNodeForever(entry.id))}
                                >
                                  <Trash2 className="mr-2 size-4" aria-hidden="true" />
                                  Delete forever
                                </DropdownMenuItem>
                              </>
                            )
                          ) : (
                            <>
                              <DropdownMenuItem asChild>
                                <Link href={locationHref}>
                                  <FolderOpen className="mr-2 size-4" aria-hidden="true" />
                                  Open location
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                disabled={busy}
                                onSelect={() => act(() => trashDriveNode(entry.id))}
                              >
                                <Trash2 className="mr-2 size-4" aria-hidden="true" />
                                Move to trash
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
    </div>
  );
}
