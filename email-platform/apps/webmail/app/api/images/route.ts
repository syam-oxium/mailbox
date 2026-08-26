import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { normalizeEmail } from '@app/lib/email';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Editor image upload: bytes go to the blob store, an opaque /api/images/<id> URL comes back. */

/** Raster image types we accept for upload. SVG is excluded (it can carry script). */
const ALLOWED_UPLOAD_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

/** 5 MB cap on an uploaded editor image, bounding memory + stored bloat. */
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Parse a data: URL of the form `data:image/png;base64,AAAA` into a content-type + raw bytes. */
function parseDataUrl(
  dataUrl: string,
): { contentType: string; bytes: Uint8Array; filename: string } | null {
  const match = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(dataUrl.trim());
  if (!match) return null;
  const contentType = match[1]!.trim().toLowerCase();
  const isBase64 = Boolean(match[2]);
  const payload = match[3]!;
  try {
    const bytes = isBase64
      ? Uint8Array.from(Buffer.from(payload, 'base64'))
      : new TextEncoder().encode(decodeURIComponent(payload));
    const ext = contentType.split('/')[1]?.replace('jpeg', 'jpg') ?? 'img';
    return { contentType, bytes, filename: `image.${ext}` };
  } catch {
    return null;
  }
}

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export async function POST(request: Request): Promise<Response> {
  await ensureSeeded();

  const actor = getActor();
  if (!actor) return json({ error: 'Unauthenticated' }, 401);

  let bytes: Uint8Array;
  let contentType: string;
  let filename: string;

  const requestType = request.headers.get('content-type') ?? '';
  if (requestType.includes('application/json')) {
    // JSON { dataUrl } — the paste/programmatic path.
    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body' }, 400);
    }
    const dataUrl =
      payload && typeof payload === 'object' && 'dataUrl' in payload
        ? (payload as { dataUrl?: unknown }).dataUrl
        : undefined;
    if (typeof dataUrl !== 'string') return json({ error: 'Missing dataUrl' }, 400);
    const parsed = parseDataUrl(dataUrl);
    if (!parsed) return json({ error: 'Malformed data URL' }, 400);
    ({ bytes, contentType, filename } = parsed);
  } else {
    // multipart/form-data with a single `file` field — the OS file-picker path.
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return json({ error: 'Invalid form data' }, 400);
    }
    const file = form.get('file');
    if (!(file instanceof File)) return json({ error: 'Missing file' }, 400);
    contentType = (file.type || '').split(';')[0]!.trim().toLowerCase();
    filename = file.name || 'image';
    bytes = new Uint8Array(await file.arrayBuffer());
  }

  contentType = contentType.split(';')[0]!.trim().toLowerCase();
  if (!ALLOWED_UPLOAD_TYPES.has(contentType)) {
    return json({ error: 'Unsupported image type' }, 415);
  }
  if (bytes.byteLength === 0) return json({ error: 'Empty file' }, 400);
  if (bytes.byteLength > MAX_UPLOAD_BYTES) return json({ error: 'Image too large' }, 413);

  // Bind the blob to its uploader so the serve route (`/api/images/<id>`) can enforce per-user
  // isolation: it serves ONLY the actor's own editor images, never another user's or a mail/chat blob
  // sharing this store. Owner is normalized to match the normalized comparison done when serving.
  const stored = await platform.blobs.put(bytes, {
    contentType,
    filename,
    owner: normalizeEmail(actor.email),
  });
  return json({ url: `/api/images/${stored.id}`, id: stored.id }, 201);
}
