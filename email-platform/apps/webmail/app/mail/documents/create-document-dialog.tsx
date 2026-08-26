'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  cn,
} from '@email-platform/ui';
import { FilePlus2, LayoutTemplate, Plus, Stamp, Upload, type LucideIcon } from 'lucide-react';
import { createBlankDocument, createDocumentFromTemplate } from './authoring-actions';
import { EStampDialog } from './templates/estamp-dialog';

export interface TemplateOption {
  id: string;
  title: string;
  category: string;
  /** Precomputed server-side so SSR and hydration render the same text. */
  updatedLabel: string;
}

/** Mirrors MAX_DOCUMENT_BYTES enforced by POST /api/documents. */
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

function CreateTile({
  icon: Icon,
  iconClass,
  label,
  hint,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  iconClass: string;
  label: string;
  hint: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border bg-card px-3 py-5 text-center transition-colors hover:border-primary/50 hover:bg-accent disabled:opacity-50"
    >
      <Icon className={cn('size-6', iconClass)} aria-hidden="true" />
      <span className="text-sm font-medium">{label}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </button>
  );
}

/**
 * The single "Create" entry point: blank document, e-stamped agreement, template, or a PDF
 * uploaded straight into the e-sign pipeline (multipart POST /api/documents — an API route
 * because server-action bodies are size-capped).
 */
export function CreateDocumentDialog({ templates }: { templates: TemplateOption[] }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const estampTriggerRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const busy = pending || uploading;

  const create = (fn: () => Promise<{ ok: boolean; id?: string; message?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await fn();
      if (result.ok && result.id) {
        setOpen(false);
        router.push(`/mail/documents/editor/${result.id}`);
      } else {
        setError(result.message ?? 'Something went wrong.');
      }
    });

  const openEstamp = () => {
    // The e-stamp dialog must live OUTSIDE this dialog (closing would unmount a nested one), so
    // close first, then forward a click to its trigger once the close has committed.
    setOpen(false);
    window.setTimeout(() => estampTriggerRef.current?.click(), 0);
  };

  const uploadPdf = async (file: File) => {
    if (file.type && file.type !== 'application/pdf') {
      setError('Only PDF files can be uploaded for signature.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('That file is over the 25 MB limit.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.set('file', file);
      const res = await fetch('/api/documents', { method: 'POST', body: form });
      const body = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !body.id) {
        setError(body.error ?? 'Upload failed.');
        return;
      }
      setOpen(false);
      router.push(`/mail/documents/${body.id}`);
      router.refresh();
    } catch {
      setError('Upload failed — check your connection and try again.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setError(null);
        }}
      >
        <DialogTrigger asChild>
          <Button size="sm">
            <Plus className="mr-1.5 size-4" aria-hidden="true" />
            Create
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create a document</DialogTitle>
            <DialogDescription>
              Start from scratch, a template, or a PDF that only needs signatures.
            </DialogDescription>
          </DialogHeader>

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          <div className="grid gap-2 sm:grid-cols-3">
            <CreateTile
              icon={FilePlus2}
              iconClass="text-primary"
              label="Blank document"
              hint="Build from an empty canvas"
              disabled={busy}
              onClick={() => create(() => createBlankDocument('Untitled document'))}
            />
            <CreateTile
              icon={Stamp}
              iconClass="text-amber-600 dark:text-amber-500"
              label="E-stamped agreement"
              hint="India e-stamp as page one"
              disabled={busy}
              onClick={openEstamp}
            />
            <CreateTile
              icon={Upload}
              iconClass="text-muted-foreground"
              label="Upload a PDF"
              hint={uploading ? 'Uploading…' : 'Send an existing PDF for signature'}
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            />
          </div>

          <div>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              From a template
            </h3>
            {templates.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                No templates yet — save any draft as a template from the editor.
              </p>
            ) : (
              <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
                {templates.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => create(() => createDocumentFromTemplate(t.id))}
                      className="flex w-full items-center gap-2.5 rounded-xl border border-transparent px-3 py-2 text-left transition-colors hover:border-border hover:bg-accent disabled:opacity-50"
                    >
                      <LayoutTemplate
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{t.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {t.category} · updated {t.updatedLabel}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            aria-label="PDF to upload for signature"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadPdf(file);
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Hidden trigger: EStampDialog opens on any click inside its trigger wrapper. */}
      <EStampDialog trigger={<span ref={estampTriggerRef} className="hidden" />} />
    </>
  );
}
