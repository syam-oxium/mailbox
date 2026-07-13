import type { StampRecord } from '@email-platform/e-stamping';
import type { DocumentStampInfo } from '@email-platform/doc-authoring';

/**
 * The ONLY writer of an authored document's e-stamp snapshot (services never import each other;
 * the app copies this denormalized view). Client-supplied patches never carry `stamp` — the
 * save/send boundaries whitelist it away — so a snapshot always traces back to a real StampRecord.
 */
export function toStampInfo(stamp: StampRecord): DocumentStampInfo {
  return {
    stampId: stamp.id,
    certificateNumber: stamp.certificate?.certificateNumber ?? stamp.gatewayStampId ?? 'PENDING',
    documentType: stamp.documentType,
    stampValue: stamp.stampValue,
    currency: stamp.currency,
    payableState: stamp.payableState,
    issuedBy: stamp.certificate?.issuedBy ?? 'e-stamp provider (pending)',
    issuedAt: stamp.certificate?.issuedAt ?? stamp.createdAt,
    validUntil: stamp.certificate?.validUntil ?? stamp.createdAt,
    parties: stamp.parties,
    status: stamp.status,
    hasUploadedDoc: Boolean(stamp.uploadedDocBlobId),
    simulated: stamp.provider === 'simulated',
  };
}
