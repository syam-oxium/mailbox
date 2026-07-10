import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { documentActor } from '@app/lib/documents-actor';
import { MAX_DOCUMENT_BYTES } from '@app/lib/doc-serving';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * Create a document (SYS-DOC-001): one `multipart/form-data` POST with `file` (+ optional `title`).
 * An API route rather than a server action because action bodies are size-capped and documents run
 * to 25 MB (same split as chat attachments).
 */
export async function POST(request: Request): Promise<Response> {
  await ensureSeeded();
  const actor = getActor();
  if (!actor) return json({ error: 'Unauthenticated' }, 401);

  // Reject an over-large body BEFORE formData() buffers it into memory (Content-Length can be
  // spoofed on chunked bodies, so the post-buffer cap below stays authoritative).
  const declaredLength = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_DOCUMENT_BYTES + 1024 * 1024) {
    return json({ error: 'File too large' }, 413);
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
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) return json({ error: 'File too large' }, 413);

  const title = String(form.get('title') ?? '').trim();
  try {
    const doc = await platform.documents.createDocument(documentActor(actor), title, {
      filename: (file.name || 'document').slice(0, 255),
      contentType: (file.type || 'application/octet-stream').slice(0, 100),
      bytes,
    });
    return json({ id: doc.id }, 201);
  } catch (error: unknown) {
    return json({ error: error instanceof Error ? error.message : 'Upload failed' }, 400);
  }
}
