'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge, Button, Input, cn } from '@email-platform/ui';
import { FileSignature, FileText, Lock, Upload, Users } from 'lucide-react';

export interface DocumentListItem {
  id: string;
  title: string;
  filename: string;
  contentType: string;
  version: number;
  updatedAt: string;
  ownerId: string;
  mine: boolean;
  sharedCount: number;
  lockedBy: string | null;
  approvalStatus: 'pending' | 'approved' | 'rejected' | null;
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // Fixed locale: rendered during SSR too — a server/browser locale mismatch is a hydration error.
  return d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' });
}

const APPROVAL_BADGE: Record<string, { label: string; className: string }> = {
  pending: {
    label: 'Approval pending',
    className: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  },
  approved: {
    label: 'Approved',
    className: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  },
  rejected: { label: 'Rejected', className: 'bg-red-500/15 text-red-600 dark:text-red-400' },
};

export function DocumentsView({ documents }: { documents: DocumentListItem[] }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Choose a file to upload.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set('file', file);
      if (title.trim()) form.set('title', title.trim());
      const res = await fetch('/api/documents', { method: 'POST', body: form });
      const body = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !body.id) {
        setError(body.error ?? 'Upload failed.');
        return;
      }
      setTitle('');
      if (fileRef.current) fileRef.current.value = '';
      router.push(`/mail/documents/${body.id}`);
      router.refresh();
    } catch {
      setError('Upload failed — check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            ref={fileRef}
            type="file"
            aria-label="File to upload"
            className="flex-1 cursor-pointer"
            disabled={busy}
          />
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (optional — defaults to the file name)"
            aria-label="Document title"
            className="flex-1"
            disabled={busy}
          />
          <Button onClick={upload} disabled={busy} className="shrink-0">
            <Upload className="mr-2 size-4" aria-hidden="true" />
            {busy ? 'Uploading…' : 'Upload document'}
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      {documents.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card/50 p-12 text-center">
          <FileSignature className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            No documents yet. Upload a PDF to version it, route it for approval, or send it for
            signature.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {documents.map((doc) => (
            <li key={doc.id}>
              <Link
                href={`/mail/documents/${doc.id}`}
                className={cn(
                  'flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-soft transition-shadow hover:shadow-card',
                )}
              >
                <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{doc.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {doc.filename} · v{doc.version} · updated {formatWhen(doc.updatedAt)}
                    {!doc.mine && ` · shared by ${doc.ownerId}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {doc.lockedBy && (
                    <Badge variant="secondary" className="gap-1">
                      <Lock className="size-3" aria-hidden="true" />
                      {doc.lockedBy}
                    </Badge>
                  )}
                  {doc.approvalStatus && (
                    <Badge
                      variant="secondary"
                      className={APPROVAL_BADGE[doc.approvalStatus]?.className}
                    >
                      {APPROVAL_BADGE[doc.approvalStatus]?.label}
                    </Badge>
                  )}
                  {doc.sharedCount > 0 && (
                    <Badge variant="secondary" className="gap-1">
                      <Users className="size-3" aria-hidden="true" />
                      {doc.sharedCount}
                    </Badge>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
