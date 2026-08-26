import { metrics, rootLogger } from '@email-platform/observability';
import { isDomainError } from '@app/lib/domain-error';
import {
  fileProtocolSubmission,
  SubmissionInvalidError,
  type ProtocolSubmission,
} from '@app/lib/protocol-submit';
import { authorizeProtocolRequest } from '@app/lib/protocol-secret';

export const dynamic = 'force-dynamic';

/**
 * SMTP submission hand-off from the protocol daemon: file the parsed client message through the
 * same send pipeline as the webmail composer (sanitize → blob-store attachments → sendComposed/
 * reply → DKIM-signed relay + Sent copy). 4xx answers are PERMANENT rejections (the daemon maps
 * them to SMTP 5xx); anything else is temporary and the client's app retries.
 */
export async function POST(request: Request): Promise<Response> {
  if (!authorizeProtocolRequest(request)) return new Response('unauthorized', { status: 401 });
  let payload: ProtocolSubmission;
  try {
    payload = (await request.json()) as ProtocolSubmission;
  } catch {
    return new Response('bad request', { status: 400 });
  }
  try {
    const { messageId } = await fileProtocolSubmission(payload);
    metrics.counter('protocol_submitted_total').inc();
    return Response.json({ ok: true, messageId });
  } catch (err) {
    if (err instanceof SubmissionInvalidError) {
      return new Response(err.message, { status: err.status });
    }
    // Domain validation from sendComposed/reply (bad recipient, attachment cap…) is permanent too.
    if (isDomainError(err)) return new Response(err.message, { status: 422 });
    rootLogger.warn('protocol submit failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return new Response('temporary failure', { status: 500 });
  }
}
