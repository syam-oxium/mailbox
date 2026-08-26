'use client';

/**
 * Info panel: document details as summary rows (status, dates, provenance, e-stamp), the
 * lifecycle explained in one glance. Post-send, links out to the signing document's detail page
 * where the envelope, audit trail and sealed PDF live.
 */

import Link from 'next/link';
import { Badge } from '@email-platform/ui';
import { ExternalLink, Stamp } from 'lucide-react';
import type { DocumentStampInfo } from '@email-platform/doc-authoring/domain/stamp-info';
import { allFields, paginate } from '@email-platform/doc-authoring/domain/blocks';
import { useEditor } from './editor-context';

export interface EditorMeta {
  id: string;
  status: 'draft' | 'sent';
  signingDocumentId: string | null;
  createdAt: string;
  updatedAt: string;
  stamp: DocumentStampInfo | null;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function InfoPanel({ meta }: { meta: EditorMeta }) {
  const { doc } = useEditor();
  const fields = allFields(doc.content);
  const pages = paginate(doc.content).length;

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Document info</h3>
        <Badge variant={meta.status === 'sent' ? 'default' : 'secondary'}>
          {meta.status === 'sent' ? 'Sent' : 'Draft'}
        </Badge>
      </header>

      <section className="space-y-2">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Details
        </h4>
        <InfoRow label="Created" value={formatDate(meta.createdAt)} />
        <InfoRow label="Updated" value={formatDate(meta.updatedAt)} />
        <InfoRow label="Pages" value={String(pages)} />
        <InfoRow label="Blocks" value={String(doc.content.length)} />
        <InfoRow label="Fillable fields" value={String(fields.length)} />
        <InfoRow label="Recipients" value={String(doc.roles.length)} />
        <InfoRow label="Variables" value={String(doc.variables.length)} />
      </section>

      {meta.stamp && (
        <section className="space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <Stamp className="size-3.5" aria-hidden="true" />
            e-Stamped instrument
          </h4>
          <InfoRow label="Certificate" value={meta.stamp.certificateNumber} />
          <InfoRow label="Duty" value={`₹${meta.stamp.stampValue} · ${meta.stamp.payableState}`} />
          {meta.stamp.parties.length > 0 && (
            <InfoRow label="Parties" value={meta.stamp.parties.join(' / ')} />
          )}
          <p className="text-[11px] text-amber-700/90 dark:text-amber-300/80">
            {meta.stamp.hasUploadedDoc
              ? 'Your uploaded e-stamp paper becomes page 1 of the rendered agreement.'
              : 'The certificate page becomes page 1 of the rendered agreement.'}
            {meta.stamp.simulated && ' Simulated — not legally valid.'}
          </p>
        </section>
      )}

      <section className="space-y-2">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Lifecycle
        </h4>
        {meta.status === 'sent' && meta.signingDocumentId ? (
          <Link
            href={`/mail/documents/${meta.signingDocumentId}`}
            className="flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            Open the signing envelope
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </Link>
        ) : (
          <p className="text-xs leading-relaxed text-muted-foreground">
            Sending renders the document to a PDF and opens a signature envelope. Signers receive
            secure links in role order; the completed PDF is certificate-stamped and sealed with
            the platform&apos;s RSA key, with a full audit trail.
          </p>
        )}
      </section>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="truncate text-right font-medium">{value}</span>
    </div>
  );
}
