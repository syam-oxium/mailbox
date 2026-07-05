import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { canSee, normalizeEmail } from '@email-platform/chat';
import { baseKindFor, categoryFor, normalizeContentType } from '@app/lib/chat-attachments';
import { signUploadToken } from '@app/lib/chat-upload-token';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Chat attachment upload (§ chat-attachments-whatsapp-plan A1/A4). One `multipart/form-data` POST with
 * `file` + `conversationId`. Ownership is bound HERE: the uploader must `canSee` the target conversation
 * (404 otherwise, never leaking existence). Bytes go to the shared blob store, which MINTS the opaque
 * `att_...` key — the client never supplies one. Instead of returning the raw key, we return an
 * HMAC-signed token binding the key to (conversationId, uploader); the send action redeems it and
 * rebuilds the attachment from the verified claims. This is the airtight confused-deputy fix.
 */

/** Hard ceiling on the whole multipart body: the largest per-category cap (25 MB) + slack for the
 * multipart boundaries and the `conversationId` field. Enforced up front from Content-Length. */
const MAX_UPLOAD_BODY_BYTES = 26 * 1024 * 1024;

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function POST(request: Request): Promise<Response> {
  await ensureSeeded();

  const actor = getActor();
  if (!actor) return json({ error: 'Unauthenticated' }, 401);

  // Reject an over-large body BEFORE `formData()` buffers the whole request into this process's memory
  // (a memory-exhaustion DoS otherwise: the per-category cap below runs only post-buffer). Content-Length
  // can be omitted/spoofed on a chunked body, so the post-buffer cap stays authoritative — this cheaply
  // stops the obvious attack. A Caddy `request_body max_size` is the network-level belt-and-suspenders.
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

  const conversationId = form.get('conversationId');
  if (typeof conversationId !== 'string' || !conversationId) {
    return json({ error: 'Missing conversationId' }, 400);
  }

  // Ownership binding at upload: the uploader must be able to see the target conversation. 404 (not
  // 403) so a non-member cannot probe conversation existence.
  const conversation = await platform.chat.getConversation(conversationId);
  if (!conversation || !canSee(conversation, actor.email)) return json({ error: 'Not found' }, 404);

  const file = form.get('file');
  if (!(file instanceof File)) return json({ error: 'Missing file' }, 400);

  const contentType = normalizeContentType(file.type);
  const category = categoryFor(contentType);
  if (!category) return json({ error: 'Unsupported file type' }, 415);

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength === 0) return json({ error: 'Empty file' }, 400);
  if (bytes.byteLength > category.maxBytes) return json({ error: 'File too large' }, 413);

  const filename = (file.name || 'attachment').slice(0, 255);
  const stored = await platform.blobs.put(bytes, { contentType, filename });

  // The client receives ONLY an opaque token — never the raw storageKey. The token is bound to the
  // conversation + uploader and redeemed at send, so no client can attach a blob it did not upload here.
  const token = signUploadToken(
    {
      storageKey: stored.id,
      conversationId,
      uploader: normalizeEmail(actor.email),
      filename,
      contentType,
      size: stored.size,
    },
    Date.now(),
  );

  return json(
    { token, filename, contentType, size: stored.size, kind: baseKindFor(contentType) },
    201,
  );
}
