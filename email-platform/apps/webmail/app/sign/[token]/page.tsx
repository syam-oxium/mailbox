import { notFound } from 'next/navigation';
import { platform, ensureSeeded } from '@app/lib/platform';
import { SignView, type SignViewProps } from './sign-view';

export const dynamic = 'force-dynamic';

/**
 * PUBLIC signer surface (SYS-DOC-003): the capability token in the URL is the whole credential —
 * external signers have no account. Invalid/cancelled tokens 404 without leaking whether the
 * envelope exists.
 */
export default async function SignPage({ params }: { params: { token: string } }) {
  await ensureSeeded();

  let view;
  try {
    view = await platform.documents.viewByToken(params.token);
  } catch {
    notFound();
  }
  const { request, signer, isActive } = view;

  const props: SignViewProps = {
    token: params.token,
    title: request.title,
    createdBy: request.createdBy,
    message: request.message ?? null,
    requestStatus: request.status,
    signerStatus: signer.status,
    signerEmail: signer.email,
    signerName: signer.name ?? null,
    isActive,
    expired:
      request.status === 'pending' &&
      !!request.expiresAt &&
      new Date().toISOString() > request.expiresAt,
    totalSigners: request.signers.length,
    signedCount: request.signers.filter((s) => s.status === 'signed').length,
    fields: (signer.fields ?? []).map((f) => ({
      id: f.id,
      label: f.label,
      type: f.type,
      required: f.required,
      ...(f.options ? { options: f.options } : {}),
    })),
  };

  return <SignView {...props} />;
}
