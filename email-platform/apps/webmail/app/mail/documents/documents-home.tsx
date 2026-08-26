'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  cn,
} from '@email-platform/ui';
import { FileText, MoreHorizontal, Stamp, Trash2 } from 'lucide-react';
import { deleteAuthoredDocument } from './authoring-actions';

export type RowStatus = 'draft' | 'uploaded' | 'waiting' | 'completed' | 'declined' | 'cancelled';
export type RowBucket = 'today' | 'yesterday' | 'week' | 'earlier';

export interface RowRecipient {
  email: string;
  name: string | null;
}

export interface DocumentRow {
  /** Unique across both sources (source-prefixed). */
  key: string;
  title: string;
  status: RowStatus;
  href: string;
  /** Authored draft id — enables the kebab "Delete draft" action. */
  draftId: string | null;
  recipients: RowRecipient[];
  stamped: boolean;
  updatedAt: string;
  /** Precomputed server-side so SSR and hydration render the same text. */
  updatedLabel: string;
  bucket: RowBucket;
}

type TabKey = 'all' | 'drafts' | 'waiting' | 'completed' | 'declined';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'waiting', label: 'Waiting for others' },
  { key: 'completed', label: 'Completed' },
  { key: 'declined', label: 'Declined' },
];

const TAB_STATUSES: Record<TabKey, RowStatus[]> = {
  all: ['draft', 'uploaded', 'waiting', 'completed', 'declined', 'cancelled'],
  drafts: ['draft', 'uploaded'],
  waiting: ['waiting'],
  completed: ['completed'],
  declined: ['declined', 'cancelled'],
};

const STATUS_META: Record<RowStatus, { label: string; dot: string; text: string }> = {
  draft: { label: 'Draft', dot: 'bg-muted-foreground', text: 'text-muted-foreground' },
  uploaded: { label: 'Uploaded', dot: 'bg-muted-foreground', text: 'text-muted-foreground' },
  waiting: { label: 'Waiting', dot: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400' },
  completed: {
    label: 'Completed',
    dot: 'bg-emerald-500',
    text: 'text-emerald-600 dark:text-emerald-400',
  },
  declined: { label: 'Declined', dot: 'bg-red-500', text: 'text-red-600 dark:text-red-400' },
  cancelled: { label: 'Cancelled', dot: 'bg-red-500', text: 'text-red-600 dark:text-red-400' },
};

const BUCKET_ORDER: RowBucket[] = ['today', 'yesterday', 'week', 'earlier'];

const BUCKET_LABEL: Record<RowBucket, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  week: 'This week',
  earlier: 'Earlier',
};

const EMPTY_COPY: Record<TabKey, { title: string; hint: string }> = {
  all: {
    title: 'No documents yet',
    hint: 'Create a document or upload a PDF to get started.',
  },
  drafts: {
    title: 'No drafts',
    hint: 'Documents you are still working on will appear here.',
  },
  waiting: {
    title: 'Nothing out for signature',
    hint: 'Documents waiting on recipients will appear here.',
  },
  completed: {
    title: 'No completed documents',
    hint: 'Fully signed documents will appear here.',
  },
  declined: {
    title: 'No declined documents',
    hint: 'Declined or cancelled signature requests will appear here.',
  },
};

function initialsOf(recipient: RowRecipient): string {
  const source = recipient.name?.trim() || recipient.email;
  const parts = source.split(/[\s._@-]+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '?';
  const second = parts[1]?.[0] ?? parts[0]?.[1] ?? '';
  return (first + second).toUpperCase();
}

function RecipientStack({ recipients }: { recipients: RowRecipient[] }) {
  const shown = recipients.slice(0, 3);
  const overflow = recipients.length - shown.length;
  return (
    <div
      className="flex shrink-0 items-center -space-x-1.5"
      title={recipients.map((r) => r.name ?? r.email).join(', ')}
    >
      {shown.map((r) => (
        <span
          key={r.email}
          className="flex size-6 items-center justify-center rounded-full border border-background bg-muted text-[10px] font-medium text-muted-foreground"
        >
          {initialsOf(r)}
        </span>
      ))}
      {overflow > 0 && (
        <span className="flex size-6 items-center justify-center rounded-full border border-background bg-muted text-[10px] font-medium text-muted-foreground">
          +{overflow}
        </span>
      )}
    </div>
  );
}

function DocumentRowItem({
  row,
  pending,
  onDeleteDraft,
}: {
  row: DocumentRow;
  pending: boolean;
  onDeleteDraft: (row: DocumentRow) => void;
}) {
  const meta = STATUS_META[row.status];
  const Icon = row.stamped ? Stamp : FileText;
  return (
    <li className="flex items-center gap-2 px-4 py-3 transition-colors hover:bg-accent/50">
      <Link href={row.href} className="flex min-w-0 flex-1 items-center gap-3">
        <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{row.title}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs">
            <span aria-hidden="true" className={cn('size-1.5 rounded-full', meta.dot)} />
            <span className={meta.text}>{meta.label}</span>
          </p>
        </div>
        {row.recipients.length > 0 && <RecipientStack recipients={row.recipients} />}
        <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
          Updated {row.updatedLabel}
        </span>
      </Link>
      {row.draftId && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${row.title}`}
              disabled={pending}
              className="shrink-0 text-muted-foreground"
            >
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => onDeleteDraft(row)}
            >
              <Trash2 className="mr-2 size-4" aria-hidden="true" />
              Delete draft
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}

/** PandaDoc-style unified home: status tabs fused to one date-bucketed document list. */
export function DocumentsHome({ rows }: { rows: DocumentRow[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>('all');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const counts = Object.fromEntries(
    TABS.map((t) => [t.key, rows.filter((r) => TAB_STATUSES[t.key].includes(r.status)).length]),
  ) as Record<TabKey, number>;

  const visible = rows.filter((r) => TAB_STATUSES[tab].includes(r.status));
  const groups = BUCKET_ORDER.map((bucket) => ({
    bucket,
    rows: visible.filter((r) => r.bucket === bucket),
  })).filter((g) => g.rows.length > 0);

  const deleteDraft = (row: DocumentRow) => {
    const draftId = row.draftId;
    if (!draftId) return;
    if (!window.confirm(`Delete the draft "${row.title}"? This cannot be undone.`)) return;
    startTransition(async () => {
      setError(null);
      const result = await deleteAuthoredDocument(draftId);
      if (!result.ok) {
        setError(result.message ?? 'Could not delete the draft.');
        return;
      }
      router.refresh();
    });
  };

  return (
    <div>
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div
        role="tablist"
        aria-label="Filter documents by status"
        className="flex items-end gap-1 overflow-x-auto px-1"
      >
        {TABS.map(({ key, label }) => {
          const active = key === tab;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(key)}
              className={cn(
                'relative shrink-0 whitespace-nowrap rounded-t-xl border px-4 py-2.5 text-sm transition-colors',
                active
                  ? '-mb-px border-border border-b-transparent bg-card font-medium text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
              <span
                className={cn('ml-1.5 text-xs', active ? 'text-primary' : 'text-muted-foreground')}
              >
                · {counts[key]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="rounded-2xl border border-border bg-card shadow-soft">
        {visible.length === 0 ? (
          <div className="flex flex-col items-center gap-1 px-6 py-16 text-center">
            <p className="font-medium">{EMPTY_COPY[tab].title}</p>
            <p className="text-sm text-muted-foreground">{EMPTY_COPY[tab].hint}</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {groups.map((group) => (
              <section key={group.bucket}>
                <h2 className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {BUCKET_LABEL[group.bucket]}
                </h2>
                <ul className="pb-1">
                  {group.rows.map((row) => (
                    <DocumentRowItem
                      key={row.key}
                      row={row}
                      pending={pending}
                      onDeleteDraft={deleteDraft}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
