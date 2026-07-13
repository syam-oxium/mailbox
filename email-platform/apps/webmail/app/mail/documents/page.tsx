import Link from 'next/link';
import { platform, ensureSeeded } from '@app/lib/platform';
import { currentDocumentActor } from '@app/lib/documents-actor';
import { currentVersion } from '@email-platform/documents';
import { Button } from '@email-platform/ui';
import { PenLine } from 'lucide-react';
import { PageShell } from '@app/components/page-shell';
import { DocumentsView, type DocumentListItem } from './documents-view';

export const dynamic = 'force-dynamic';

export default async function DocumentsPage() {
  await ensureSeeded();
  const actor = currentDocumentActor();
  const docs = await platform.documents.listDocuments(actor);
  const items: DocumentListItem[] = docs.map((d) => {
    const v = currentVersion(d);
    return {
      id: d.id,
      title: d.title,
      filename: v.filename,
      contentType: v.contentType,
      version: v.version,
      updatedAt: d.updatedAt,
      ownerId: d.ownerId,
      mine: d.ownerId === actor.email,
      sharedCount: d.shares.length,
      lockedBy: d.lock?.heldBy ?? null,
      approvalStatus: d.approval?.status ?? null,
    };
  });

  return (
    <PageShell
      title="Documents"
      description="Upload, version, approve and send documents for signature."
      width="wide"
      actions={
        <Button asChild size="sm">
          <Link href="/mail/documents/templates">
            <PenLine className="mr-1.5 size-4" aria-hidden="true" />
            Create document
          </Link>
        </Button>
      }
    >
      <DocumentsView documents={items} />
    </PageShell>
  );
}
