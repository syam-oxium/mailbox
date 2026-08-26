'use client';

/**
 * Draft version history (SYS-DAU-009): automatic pre-edit snapshots, newest first, restore with
 * a confirm. Restore is append-only server-side — the current head is snapshotted before being
 * replaced — and the editor reloads so the client state can't fight the restored document.
 */

import { useEffect, useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@email-platform/ui';
import { History, RotateCcw } from 'lucide-react';
import {
  listDocumentRevisions,
  restoreDocumentRevision,
  type RevisionSummary,
} from '../../authoring-actions';

function formatAt(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function VersionsDialog({
  documentId,
  open,
  onOpenChange,
  saveBusy,
}: {
  documentId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Restoring mid-save could race the autosave — the button waits it out. */
  saveBusy: boolean;
}) {
  const [revisions, setRevisions] = useState<RevisionSummary[] | null>(null);
  const [headRestoredFrom, setHeadRestoredFrom] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRevisions(null);
    setError(null);
    void listDocumentRevisions(documentId).then((result) => {
      if (result.ok) {
        setRevisions(result.revisions ?? []);
        setHeadRestoredFrom(result.restoredFrom);
      } else {
        setError(result.message ?? 'Could not load versions.');
      }
    });
  }, [open, documentId]);

  const restore = async (at: string) => {
    if (
      !window.confirm(
        `Restore the version from ${formatAt(at)}? The current state is kept as a snapshot.`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    const result = await restoreDocumentRevision(documentId, at);
    if (result.ok) {
      // Full reload: the editor's client state must re-initialise from the restored document.
      window.location.reload();
      return;
    }
    setError(result.message ?? 'Restore failed.');
    setBusy(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="size-4" aria-hidden="true" />
            Version history
          </DialogTitle>
          <DialogDescription>
            Snapshots are taken automatically while you edit. Restoring keeps the current state as
            its own snapshot — nothing is ever lost.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between rounded-md border border-primary/40 bg-primary/5 px-3 py-2">
            <div>
              <p className="text-sm font-medium">Current version</p>
              {headRestoredFrom && (
                <p className="text-xs text-muted-foreground">
                  Restored from {formatAt(headRestoredFrom)}
                </p>
              )}
            </div>
          </div>

          {revisions === null && !error && (
            <p className="px-1 py-3 text-sm text-muted-foreground">Loading…</p>
          )}
          {revisions?.length === 0 && (
            <p className="px-1 py-3 text-sm text-muted-foreground">
              No snapshots yet — keep editing and they&apos;ll appear here.
            </p>
          )}
          {revisions?.map((revision) => (
            <div
              key={revision.at}
              className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{formatAt(revision.at)}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {revision.title} · {revision.blocks} block{revision.blocks === 1 ? '' : 's'}
                  {revision.restoredFrom && ` · restored from ${formatAt(revision.restoredFrom)}`}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || saveBusy}
                onClick={() => restore(revision.at)}
              >
                <RotateCcw className="mr-1 size-3.5" aria-hidden="true" />
                Restore
              </Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
