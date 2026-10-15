'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
} from '@email-platform/ui';
import type { ShareAccess } from '@email-platform/drive/domain/share';
import { Check, Copy, Link2, Lock, Trash2 } from 'lucide-react';
import type { DriveEntryVM, ShareLinkVM } from './drive-vm';
import {
  createDriveShareLink,
  deleteDriveShareLink,
  listDriveShareLinks,
  revokeDriveShareLink,
  updateDriveShareLink,
  type ShareLinksResult,
} from './actions';

interface ShareDialogProps {
  /** The file or folder being shared; null closes the dialog. */
  entry: DriveEntryVM | null;
  onClose: () => void;
}

const EXPIRY_CHOICES: { value: number | null; label: string }[] = [
  { value: null, label: "Doesn't expire" },
  { value: 1, label: 'Expires in 1 day' },
  { value: 7, label: 'Expires in 7 days' },
  { value: 30, label: 'Expires in 30 days' },
];

const SELECT_CLASS =
  'mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground';

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // Fixed locale, as everywhere in Drive: the browser's own locale would differ from the server's.
  return d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** "Anyone with the link can …", in the words the owner picked. */
function accessLabel(access: ShareAccess): string {
  return access === 'download' ? 'View and download' : 'View only — no downloads';
}

function statusNote(link: ShareLinkVM): string | null {
  if (link.status === 'revoked') return 'Revoked — this link no longer opens.';
  if (link.status === 'expired') return 'Expired — this link no longer opens.';
  if (link.expiresAt) return `Expires ${formatWhen(link.expiresAt)}`;
  return null;
}

/**
 * Link sharing for one Drive item (SYS-DRV-002): mint links, see who has opened them, and switch
 * them off. The absolute URL is only ever assembled in the browser (`origin` + the server's path),
 * so the app never needs to be told its own public hostname.
 */
export function ShareDialog({ entry, onClose }: ShareDialogProps) {
  const [links, setLinks] = useState<ShareLinkVM[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [access, setAccess] = useState<ShareAccess>('download');
  const [expiresInDays, setExpiresInDays] = useState<number | null>(null);
  const [password, setPassword] = useState('');

  const apply = useCallback((result: ShareLinksResult) => {
    if (result.ok) {
      setLinks(result.links);
      setError(null);
    } else {
      setError(result.message ?? 'Something went wrong.');
    }
  }, []);

  // Links are only ever needed while the dialog is open, so they load with it rather than riding
  // along on every listing render.
  useEffect(() => {
    if (!entry) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPassword('');
    setAccess('download');
    setExpiresInDays(null);
    listDriveShareLinks(entry.id)
      .then((result) => {
        if (!cancelled) apply(result);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the links for this item.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entry, apply]);

  const act = async (fn: () => Promise<ShareLinksResult>) => {
    setBusy(true);
    try {
      apply(await fn());
    } catch {
      setError('Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (link: ShareLinkVM) => {
    const url = `${window.location.origin}${link.path}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(link.id);
      window.setTimeout(() => setCopiedId((id) => (id === link.id ? null : id)), 2000);
    } catch {
      // Clipboard access can be refused (insecure origin, denied permission) — show the URL so it
      // can still be copied by hand rather than failing silently.
      setError(url);
    }
  };

  return (
    <Dialog open={entry !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="truncate">Share “{entry?.name}”</DialogTitle>
          <DialogDescription>
            Anyone with the link can open it — no account needed. Links are read-only.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription className="break-all">{error}</AlertDescription>
          </Alert>
        )}

        {/* Existing links */}
        <div className="space-y-2">
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading links…</p>
          ) : links.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No links yet. Create one below to start sharing.
            </p>
          ) : (
            links.map((link) => {
              const note = statusNote(link);
              const dead = link.status !== 'active';
              return (
                <div
                  key={link.id}
                  className="rounded-xl border border-border p-3 text-sm"
                  data-status={link.status}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p className="flex items-center gap-1.5 font-medium">
                        <Link2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        <span className={dead ? 'text-muted-foreground line-through' : ''}>
                          {accessLabel(link.access)}
                        </span>
                        {link.hasPassword && (
                          <Lock
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-label="Password protected"
                          />
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {note ? `${note} · ` : ''}
                        {link.accessCount === 0
                          ? 'Not opened yet'
                          : `Opened ${link.accessCount} time${link.accessCount === 1 ? '' : 's'}`}
                        {link.lastAccessedAt ? `, last ${formatWhen(link.lastAccessedAt)}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {!dead && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => copy(link)}
                        >
                          {copiedId === link.id ? (
                            <Check className="size-4" aria-hidden="true" />
                          ) : (
                            <Copy className="size-4" aria-hidden="true" />
                          )}
                          <span className="ml-1.5">{copiedId === link.id ? 'Copied' : 'Copy'}</span>
                        </Button>
                      )}
                      {entry && !dead && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => act(() => revokeDriveShareLink(entry.id, link.id))}
                        >
                          Revoke
                        </Button>
                      )}
                      {entry && dead && (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Remove link"
                          disabled={busy}
                          onClick={() => act(() => deleteDriveShareLink(entry.id, link.id))}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                  {!dead && entry && (
                    <label className="mt-2 block text-xs text-muted-foreground">
                      Access
                      <select
                        className={SELECT_CLASS}
                        value={link.access}
                        disabled={busy}
                        onChange={(e) =>
                          act(() =>
                            updateDriveShareLink(entry.id, link.id, {
                              access: e.target.value as ShareAccess,
                            }),
                          )
                        }
                      >
                        <option value="download">View and download</option>
                        <option value="view">View only — no downloads</option>
                      </select>
                    </label>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* New link */}
        <form
          className="space-y-3 border-t border-border pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!entry) return;
            const chosen = password.trim() === '' ? null : password;
            act(() =>
              createDriveShareLink(entry.id, {
                access,
                password: chosen,
                expiresInDays,
              }),
            ).then(() => setPassword(''));
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs text-muted-foreground">
              Anyone with the link can
              <select
                className={SELECT_CLASS}
                value={access}
                onChange={(e) => setAccess(e.target.value as ShareAccess)}
              >
                <option value="download">View and download</option>
                <option value="view">View only — no downloads</option>
              </select>
            </label>
            <label className="block text-xs text-muted-foreground">
              Expiry
              <select
                className={SELECT_CLASS}
                value={expiresInDays === null ? 'never' : String(expiresInDays)}
                onChange={(e) =>
                  setExpiresInDays(e.target.value === 'never' ? null : Number(e.target.value))
                }
              >
                {EXPIRY_CHOICES.map((choice) => (
                  <option
                    key={choice.label}
                    value={choice.value === null ? 'never' : String(choice.value)}
                  >
                    {choice.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-xs text-muted-foreground">
            Password (optional)
            <Input
              type="password"
              className="mt-1"
              value={password}
              autoComplete="new-password"
              placeholder="Leave empty for an open link"
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <Button type="submit" disabled={busy || loading} className="w-full sm:w-auto">
            <Link2 className="mr-1.5 size-4" aria-hidden="true" />
            Create link
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
