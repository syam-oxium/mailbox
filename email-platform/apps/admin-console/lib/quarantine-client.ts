import { platform } from './platform';

/**
 * Admin-console client for the WEBMAIL-OWNED durable quarantine. Webmail runs the durable store and
 * is the sole mailbox writer, so review happens over its secret-gated /api/quarantine API — a
 * release there genuinely re-delivers the retained message. Authenticated with the same
 * INBOUND_SECRET channel the welcome-mail sender already uses (one internal trust channel).
 *
 * Fallback: with no webmail URL/secret configured (local dev, tests), reviews run against the
 * in-process demo store so the page keeps working — but entries then live only in THIS process.
 *
 * Env is read PER CALL, never at module scope — route handlers and server actions are separate
 * bundles (the chat-upload-token lesson).
 */

export interface QuarantineEntryView {
  id: string;
  messageId: string;
  reason: string;
  state: string;
  quarantinedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  from?: string;
  to?: string[];
  subject?: string;
  hasContent: boolean;
}

export interface ReviewResult {
  ok: boolean;
  delivered?: number;
  dropped?: string[];
  error?: string;
}

/** Webmail's /api/quarantine POST response body (success and 502 shapes). */
interface ReviewResponseBody {
  ok?: boolean;
  delivered?: number;
  dropped?: string[];
  error?: string;
}

export type QuarantineSource = 'webmail' | 'local';

function config(): { base: string; secret: string } | null {
  const secret = process.env.INBOUND_SECRET?.trim();
  const explicit = process.env.WEBMAIL_INTERNAL_URL?.trim();
  const derived = process.env.WEBMAIL_INBOUND_URL?.trim()?.replace(/\/api\/inbound\/?$/, '');
  const base = (explicit || derived || '').replace(/\/$/, '');
  return secret && base ? { base, secret } : null;
}

export function quarantineSource(): QuarantineSource {
  return config() ? 'webmail' : 'local';
}

export async function listQuarantineEntries(): Promise<{
  source: QuarantineSource;
  entries: QuarantineEntryView[];
}> {
  const cfg = config();
  if (!cfg) {
    const entries = (await platform.inbound.listQuarantine()).map((e): QuarantineEntryView => ({
      id: e.id,
      messageId: e.messageId,
      reason: e.reason,
      state: e.state,
      quarantinedAt: e.quarantinedAt.toISOString(),
      ...(e.reviewedBy ? { reviewedBy: e.reviewedBy } : {}),
      ...(e.reviewedAt ? { reviewedAt: e.reviewedAt.toISOString() } : {}),
      ...(e.reviewNote ? { reviewNote: e.reviewNote } : {}),
      ...(e.from ? { from: e.from } : {}),
      ...(e.to ? { to: e.to } : {}),
      ...(e.subject !== undefined ? { subject: e.subject } : {}),
      hasContent: Boolean(e.contentRef),
    }));
    return { source: 'local', entries };
  }
  const res = await fetch(`${cfg.base}/api/quarantine`, {
    headers: { 'x-inbound-secret': cfg.secret },
    signal: AbortSignal.timeout(5_000),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`quarantine list failed: ${res.status}`);
  const body = (await res.json()) as { entries?: QuarantineEntryView[] };
  return { source: 'webmail', entries: body.entries ?? [] };
}

export async function reviewQuarantineEntry(
  action: 'release' | 'deny',
  id: string,
  reviewer: string,
  note?: string,
): Promise<ReviewResult> {
  const cfg = config();
  if (!cfg) {
    try {
      if (action === 'release') await platform.inbound.releaseQuarantine(id, reviewer, note);
      else await platform.inbound.denyQuarantine(id, reviewer, note);
      // The local demo store retains no content — a release is a state transition only.
      return { ok: true, delivered: 0, dropped: [] };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'review failed' };
    }
  }
  const res = await fetch(`${cfg.base}/api/quarantine`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-inbound-secret': cfg.secret },
    body: JSON.stringify({ action, id, reviewer, ...(note ? { note } : {}) }),
    signal: AbortSignal.timeout(10_000),
  });
  // Read ONCE as text: webmail answers JSON on success/502 but plain text on 401/403/404/409.
  const rawBody = await res.text().catch(() => '');
  let body: ReviewResponseBody | null = null;
  try {
    body = JSON.parse(rawBody) as ReviewResponseBody;
  } catch {
    body = null;
  }
  if (!res.ok) {
    return { ok: false, error: body?.error || rawBody.trim() || `review failed (${res.status})` };
  }
  return { ok: true, delivered: body?.delivered ?? 0, dropped: body?.dropped ?? [] };
}
