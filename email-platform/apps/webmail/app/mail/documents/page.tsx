import Link from 'next/link';
import { platform, ensureSeeded } from '@app/lib/platform';
import { currentDocumentActor } from '@app/lib/documents-actor';
import { currentAuthoringActor } from '@app/lib/authoring-actor';
import type { SignatureRequest } from '@email-platform/documents';
import { Button } from '@email-platform/ui';
import { LayoutTemplate } from 'lucide-react';
import { PageShell } from '@app/components/page-shell';
import { DocumentsHome, type DocumentRow } from './documents-home';
import { CreateDocumentDialog, type TemplateOption } from './create-document-dialog';
import { dateBucket, recipientsFromRequest, relativeTime, statusFromRequest } from './home-data';

export const dynamic = 'force-dynamic';

/** The request whose status defines the row: the open envelope if any, else the most recent. */
function activeRequest(requests: SignatureRequest[]): SignatureRequest | null {
  return requests.find((r) => r.status === 'pending') ?? requests[0] ?? null;
}

export default async function DocumentsPage() {
  await ensureSeeded();
  const docActor = currentDocumentActor();
  const authoringActor = currentAuthoringActor();

  const [records, authored, templates] = await Promise.all([
    platform.documents.listDocuments(docActor),
    platform.authoring.listDocuments(authoringActor),
    platform.authoring.listTemplates(authoringActor),
  ]);

  // Active/latest signature request per e-sign record (getDocument sorts them newest-first).
  const requestByDocument = new Map<string, SignatureRequest | null>();
  await Promise.all(
    records.map(async (record) => {
      try {
        const { requests } = await platform.documents.getDocument(docActor, record.id);
        requestByDocument.set(record.id, activeRequest(requests));
      } catch {
        requestByDocument.set(record.id, null);
      }
    }),
  );

  const now = new Date();

  const authoredRows: DocumentRow[] = authored.map((doc) => {
    const isDraft = doc.status === 'draft';
    const signingId = doc.signingDocumentId;
    const request = !isDraft && signingId ? (requestByDocument.get(signingId) ?? null) : null;
    return {
      key: `authored:${doc.id}`,
      title: doc.title,
      status: isDraft || !signingId ? 'draft' : statusFromRequest(request, 'waiting'),
      href:
        isDraft || !signingId ? `/mail/documents/editor/${doc.id}` : `/mail/documents/${signingId}`,
      draftId: isDraft ? doc.id : null,
      recipients: recipientsFromRequest(request),
      stamped: doc.stamp !== null,
      updatedAt: doc.updatedAt,
      updatedLabel: relativeTime(doc.updatedAt, now),
      bucket: dateBucket(doc.updatedAt, now),
    };
  });

  // Uploaded e-sign records that did not originate from an authored document.
  const authoredSigningIds = new Set(
    authored.map((d) => d.signingDocumentId).filter((id): id is string => id !== null),
  );
  const uploadedRows: DocumentRow[] = records
    .filter((record) => !authoredSigningIds.has(record.id))
    .map((record) => {
      const request = requestByDocument.get(record.id) ?? null;
      return {
        key: `document:${record.id}`,
        title: record.title,
        status: statusFromRequest(request, 'uploaded'),
        href: `/mail/documents/${record.id}`,
        draftId: null,
        recipients: recipientsFromRequest(request),
        stamped: false,
        updatedAt: record.updatedAt,
        updatedLabel: relativeTime(record.updatedAt, now),
        bucket: dateBucket(record.updatedAt, now),
      };
    });

  const rows = [...authoredRows, ...uploadedRows].sort(
    (a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.key.localeCompare(b.key),
  );

  const templateOptions: TemplateOption[] = templates.map((t) => ({
    id: t.id,
    title: t.title,
    category: t.category,
    updatedLabel: relativeTime(t.updatedAt, now),
  }));

  return (
    <PageShell
      title="Documents"
      description="Everything you are drafting, sending and signing — in one list."
      width="wide"
      actions={
        <>
          <Button asChild variant="outline" size="sm">
            <Link href="/mail/documents/templates">
              <LayoutTemplate className="mr-1.5 size-4" aria-hidden="true" />
              Templates
            </Link>
          </Button>
          <CreateDocumentDialog templates={templateOptions} />
        </>
      }
    >
      <DocumentsHome rows={rows} />
    </PageShell>
  );
}
