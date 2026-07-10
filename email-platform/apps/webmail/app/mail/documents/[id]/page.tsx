import { notFound } from 'next/navigation';
import { platform, ensureSeeded } from '@app/lib/platform';
import { currentDocumentActor } from '@app/lib/documents-actor';
import { canEdit, canManage, currentApprover } from '@email-platform/documents';
import { PageShell } from '@app/components/page-shell';
import { DocumentDetailView, type DocumentDetailProps } from './document-detail';

export const dynamic = 'force-dynamic';

export default async function DocumentDetailPage({ params }: { params: { id: string } }) {
  await ensureSeeded();
  const actor = currentDocumentActor();

  let detail;
  try {
    detail = await platform.documents.getDocument(actor, params.id);
  } catch {
    notFound();
  }
  const { document: doc, audit, requests } = detail;
  const manage = canManage(doc, actor);

  const props: DocumentDetailProps = {
    id: doc.id,
    title: doc.title,
    ownerId: doc.ownerId,
    myEmail: actor.email,
    canEdit: canEdit(doc, actor),
    canManage: manage,
    lock: doc.lock,
    versions: [...doc.versions].reverse().map((v) => ({
      version: v.version,
      filename: v.filename,
      contentType: v.contentType,
      size: v.size,
      uploadedBy: v.uploadedBy,
      uploadedAt: v.uploadedAt,
      note: v.note ?? null,
    })),
    shares: doc.shares,
    approval: doc.approval
      ? {
          status: doc.approval.status,
          requestedBy: doc.approval.requestedBy,
          version: doc.approval.version,
          message: doc.approval.message ?? null,
          myTurn: currentApprover(doc.approval) === actor.email,
          steps: doc.approval.steps.map((s) => ({
            approver: s.approver,
            status: s.status,
            decidedAt: s.decidedAt ?? null,
            comment: s.comment ?? null,
          })),
        }
      : null,
    // Signer tokens are signing capabilities — only the document manager gets copyable links.
    requests: requests.map((r) => ({
      id: r.id,
      status: r.status,
      createdBy: r.createdBy,
      createdAt: r.createdAt,
      version: r.version,
      message: r.message ?? null,
      completedAt: r.completed?.sealedAt ?? null,
      sealedSha256: r.completed?.sha256 ?? null,
      finalizeError: r.finalizeError ?? null,
      signers: r.signers.map((s) => ({
        email: s.email,
        name: s.name ?? null,
        order: s.order,
        status: s.status,
        viewedAt: s.viewedAt ?? null,
        signedAt: s.signedAt ?? null,
        declineReason: s.declineReason ?? null,
        signPath: manage ? `/sign/${s.token}` : null,
      })),
    })),
    audit: audit.map((e) => ({
      id: e.id,
      at: e.at,
      actor: e.actor,
      action: e.action,
      detail: e.detail ?? null,
    })),
  };

  return (
    <PageShell title={doc.title} description={`Owned by ${doc.ownerId}`} width="wide">
      <DocumentDetailView {...props} />
    </PageShell>
  );
}
