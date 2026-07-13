import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { authoringActorFor } from '@app/lib/authoring-actor';
import { toStampInfo } from '@app/lib/estamp-snapshot';
import { DomainError } from '@email-platform/domain-core';
import type { StampRecord } from '@email-platform/e-stamping';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const MAX_UPLOAD_BODY_BYTES = 12 * 1024 * 1024; // 10 MB e-stamp PDF + form slack

/**
 * SYS-EST-003/004 — the "E-stamped agreement" starting-page option: one POST that acquires an
 * e-stamp (gateway or simulated) — or registers the user's uploaded e-stamp certificate PDF —
 * and creates the authored document carrying the stamp snapshot. A multipart Route Handler
 * because of the optional PDF upload (server-action bodies are size-capped).
 */
export async function POST(request: Request): Promise<Response> {
  await ensureSeeded();
  const actor = getActor();
  if (!actor) return json({ error: 'Unauthenticated' }, 401);

  const declaredLength = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_UPLOAD_BODY_BYTES) {
    return json({ error: 'File too large' }, 413);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: 'Invalid form data' }, 400);
  }

  const field = (name: string): string => String(form.get(name) ?? '').trim();
  const title = field('title') || 'E-stamped agreement';
  const documentType = field('documentType');
  const payableState = field('payableState');
  const parties = field('parties')
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const file = form.get('file');

  const authoringActor = authoringActorFor(actor);

  try {
    let stamp: StampRecord;
    // Presence of the file field selects the upload path; a 0-byte file must fail the service's
    // "empty file" validation, never silently fall through to a (paid) gateway acquisition.
    if (file instanceof File) {
      // The user already holds an e-stamp certificate — register it and use its PDF.
      stamp = await platform.estamping.attachUploadedStamp(authoringActor, {
        documentType,
        payableState,
        stampValue: Number(field('stampValue')),
        parties,
        certificateNumber: field('certificateNumber'),
        bytes: new Uint8Array(await file.arrayBuffer()),
        contentType: file.type || 'application/pdf',
        filename: (file.name || 'e-stamp.pdf').slice(0, 255),
      });
    } else {
      const stampValueRaw = field('stampValue');
      const transactionValueRaw = field('transactionValue');
      stamp = await platform.estamping.acquireStamp(authoringActor, {
        documentType,
        payableState,
        stampValue: stampValueRaw ? Number(stampValueRaw) : undefined,
        transactionValue: transactionValueRaw ? Number(transactionValueRaw) : undefined,
        parties,
        subject: title,
      });
    }

    const doc = await platform.authoring.createBlank(authoringActor, title);
    await platform.authoring.updateDocument(authoringActor, doc.id, {
      stamp: toStampInfo(stamp),
    });
    return json(
      {
        id: doc.id,
        stampId: stamp.id,
        stampStatus: stamp.status,
        // Real-gateway acquisitions settle after payment; the client can open this to pay.
        paymentUrl: stamp.paymentUrl ?? null,
      },
      201,
    );
  } catch (error: unknown) {
    if (error instanceof DomainError) return json({ error: error.message }, 400);
    return json(
      { error: error instanceof Error ? error.message : 'e-stamp acquisition failed' },
      500,
    );
  }
}
