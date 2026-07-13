'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Badge, Button, cn } from '@email-platform/ui';
import { FilePlus2, FileText, LayoutTemplate, Stamp, Trash2 } from 'lucide-react';
import {
  createBlankDocument,
  createDocumentFromTemplate,
  deleteAuthoredDocument,
  deleteTemplate,
} from '../authoring-actions';
import { EStampDialog } from './estamp-dialog';

export interface TemplateItem {
  id: string;
  title: string;
  category: string;
  blocks: number;
  preview: string;
}

export interface DraftItem {
  id: string;
  title: string;
  blocks: number;
  updatedAt: string;
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });
}

export function TemplatesView({
  templates,
  drafts,
}: {
  templates: TemplateItem[];
  drafts: DraftItem[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const open = (fn: () => Promise<{ ok: boolean; id?: string; message?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await fn();
      if (result.ok && result.id) {
        router.push(`/mail/documents/editor/${result.id}`);
      } else if (!result.ok) {
        setError(result.message ?? 'Something went wrong.');
      } else {
        router.refresh();
      }
    });

  return (
    <div className="space-y-8">
      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <section>
        <h2 className="mb-3 text-sm font-semibold text-muted-foreground">Start here</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button
            disabled={pending}
            onClick={() => open(() => createBlankDocument('Untitled document'))}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-card p-8 text-center transition-colors hover:border-primary/50 hover:bg-accent"
          >
            <FilePlus2 className="size-8 text-primary" aria-hidden="true" />
            <span className="font-medium">Blank document</span>
            <span className="text-xs text-muted-foreground">Build from an empty canvas</span>
          </button>

          <EStampDialog
            trigger={
              <button
                disabled={pending}
                className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-amber-500/40 bg-card p-8 text-center transition-colors hover:border-amber-500/70 hover:bg-accent"
              >
                <Stamp className="size-8 text-amber-600 dark:text-amber-500" aria-hidden="true" />
                <span className="font-medium">E-stamped agreement</span>
                <span className="text-xs text-muted-foreground">
                  Acquire an India e-stamp — or attach yours — as page one
                </span>
              </button>
            }
          />

          {templates.map((t) => (
            <div
              key={t.id}
              className="group relative flex flex-col rounded-2xl border border-border bg-card p-4 shadow-soft transition-shadow hover:shadow-card"
            >
              <button
                disabled={pending}
                onClick={() => open(() => createDocumentFromTemplate(t.id))}
                className="flex flex-1 flex-col text-left"
              >
                <div className="mb-2 flex items-center gap-2">
                  <LayoutTemplate className="size-5 text-muted-foreground" aria-hidden="true" />
                  <Badge variant="secondary">{t.category}</Badge>
                </div>
                <p className="font-medium">{t.title}</p>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                  {t.preview || `${t.blocks} block${t.blocks === 1 ? '' : 's'}`}
                </p>
              </button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete template ${t.title}`}
                disabled={pending}
                className="absolute right-2 top-2 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                onClick={() => open(() => deleteTemplate(t.id))}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>
      </section>

      {drafts.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-muted-foreground">Your drafts</h2>
          <ul className="space-y-2">
            {drafts.map((d) => (
              <li
                key={d.id}
                className={cn(
                  'flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-soft transition-shadow hover:shadow-card',
                )}
              >
                <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <button
                  onClick={() => router.push(`/mail/documents/editor/${d.id}`)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate font-medium">{d.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.blocks} block{d.blocks === 1 ? '' : 's'} · edited {formatWhen(d.updatedAt)}
                  </p>
                </button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete draft ${d.title}`}
                  disabled={pending}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => open(() => deleteAuthoredDocument(d.id))}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
