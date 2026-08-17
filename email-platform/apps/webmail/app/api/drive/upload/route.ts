import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { DomainError } from '@email-platform/domain-core/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Drive file upload: one `multipart/form-data` POST with `file` (+ optional `parentId`). An API
 * route rather than a server action because action bodies are size-capped (same split as chat
 * attachments / documents). The service enforces the three storage gates — real disk head-room,
 * the shared pool, and the organisation's share of it — and its DomainError messages are exactly
 * what the user should read, so they pass through verbatim.
 */

/** Per-file ceiling. Files buffer in memory here, so keep this bounded. */
const MAX_DRIVE_FILE_BYTES = 100 * 1024 * 1024;
/** Slack for multipart boundaries + the `parentId` field on top of the file cap. */
const MAX_UPLOAD_BODY_BYTES = MAX_DRIVE_FILE_BYTES + 1024 * 1024;

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function POST(request: Request): Promise<Response> {
  await ensureSeeded();
  const actor = getActor();
  if (!actor) return json({ error: 'Unauthenticated' }, 401);

  // Reject an over-large body BEFORE formData() buffers it into memory (Content-Length can be
  // spoofed on chunked bodies, so the post-buffer cap below stays authoritative).
  const declaredLength = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_UPLOAD_BODY_BYTES) {
    return json({ error: 'File too large (100 MB max).' }, 413);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: 'Invalid form data' }, 400);
  }
  const file = form.get('file');
  if (!(file instanceof File)) return json({ error: 'Missing file' }, 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength === 0) return json({ error: 'Empty file' }, 400);
  if (bytes.byteLength > MAX_DRIVE_FILE_BYTES) {
    return json({ error: 'File too large (100 MB max).' }, 413);
  }

  const rawParent = form.get('parentId');
  const parentId = typeof rawParent === 'string' && rawParent !== '' ? rawParent : null;

  try {
    const node = await platform.drive.upload({ email: actor.email }, parentId, {
      filename: (file.name || 'file').slice(0, 255),
      contentType: (file.type || 'application/octet-stream').slice(0, 100),
      bytes,
    });
    return json({ id: node.id }, 201);
  } catch (error: unknown) {
    // Quota / disk / validation errors carry user-facing messages; 507 marks the storage ones.
    if (error instanceof DomainError) {
      const storage = ['DRIVE_QUOTA_EXCEEDED', 'DRIVE_POOL_EXHAUSTED', 'DRIVE_DISK_FULL'];
      return json({ error: error.message }, storage.includes(error.code) ? 507 : 400);
    }
    return json({ error: 'Upload failed' }, 500);
  }
}
