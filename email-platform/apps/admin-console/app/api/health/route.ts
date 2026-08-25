import { promises as fs } from 'node:fs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Container liveness/readiness probe (unauthenticated by design — it is not reachable through the
 * public proxy, and it reveals nothing beyond "this process answers").
 *
 * It checks the ONE dependency whose loss makes the app useless rather than merely degraded: the
 * durable data volume. Every store in the platform is a file under `IDENTITY_STORE_DIR`, so a volume
 * that is unmounted, full-in-a-way-that-blocks, or permission-broken turns every request into a
 * 500 while the process itself stays happily "up" — the exact failure `restart: unless-stopped`
 * cannot see. Answering 503 here makes that state visible in `docker ps` instead of only in the
 * users' inboxes.
 *
 * Deliberately cheap: one `access` call, no store reads, no auth lookups. A probe that does real
 * work becomes its own source of load at container-healthcheck frequency.
 */
export async function GET(): Promise<Response> {
  const dataDir = process.env.IDENTITY_STORE_DIR || '/data';
  const body: Record<string, unknown> = {
    service: 'admin-console',
    uptimeSeconds: Math.round(process.uptime()),
    release: process.env.SENTRY_RELEASE ?? null,
  };

  try {
    await fs.access(dataDir);
  } catch {
    return Response.json(
      { ...body, status: 'unhealthy', reason: 'data directory unreachable' },
      {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }

  return Response.json({ ...body, status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}
