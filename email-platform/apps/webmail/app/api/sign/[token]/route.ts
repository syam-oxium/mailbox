import { platform, ensureSeeded } from '@app/lib/platform';
import { DomainError } from '@email-platform/domain-core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const TOKEN = /^[A-Za-z0-9_-]{20,128}$/;
/** Signature PNG data-url ceiling — matches the service-side validation. */
const MAX_BODY_BYTES = 512 * 1024;

interface SignBody {
  action?: unknown;
  typedName?: unknown;
  signatureImage?: unknown;
  fieldValues?: unknown;
  reason?: unknown;
}

/** Shape-gate the submitted field values; the domain does the real spec validation. */
function parseFieldValues(value: unknown): Record<string, string> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const entries = Object.entries(value as Record<string, unknown>).filter(
    ([, v]) => typeof v === 'string',
  ) as Array<[string, string]>;
  if (entries.length === 0) return undefined;
  if (entries.length > 60) return undefined;
  return Object.fromEntries(entries.map(([k, v]) => [k.slice(0, 128), v.slice(0, 2000)]));
}

/**
 * Public signer endpoint (SYS-DOC-003): the token IS the credential — no session. `sign` records
 * the typed-name consent (+ optional drawn PNG) with the caller's IP/UA for the certificate page;
 * `decline` settles the envelope. All domain errors surface as 4xx with their message.
 */
export async function POST(
  request: Request,
  { params }: { params: { token: string } },
): Promise<Response> {
  await ensureSeeded();
  if (!TOKEN.test(params.token)) return json({ error: 'Invalid link' }, 404);

  const declaredLength = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return json({ error: 'Request too large' }, 413);
  }

  let body: SignBody;
  try {
    body = (await request.json()) as SignBody;
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    undefined;
  const userAgent = request.headers.get('user-agent')?.slice(0, 255) || undefined;

  try {
    if (body.action === 'decline') {
      const reason = typeof body.reason === 'string' ? body.reason.slice(0, 1000) : undefined;
      const request_ = await platform.documents.declineByToken(params.token, reason);
      return json({ status: request_.status }, 200);
    }
    if (body.action === 'sign') {
      const typedName = typeof body.typedName === 'string' ? body.typedName.slice(0, 200) : '';
      const signatureImage =
        typeof body.signatureImage === 'string' && body.signatureImage.length > 0
          ? body.signatureImage
          : undefined;
      const request_ = await platform.documents.signByToken(params.token, {
        typedName,
        signatureImage,
        fieldValues: parseFieldValues(body.fieldValues),
        ip,
        userAgent,
      });
      return json({ status: request_.status }, 200);
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (error: unknown) {
    if (error instanceof DomainError) {
      return json({ error: error.message }, error.code === 'NOT_FOUND' ? 404 : 409);
    }
    return json({ error: 'Something went wrong' }, 500);
  }
}
