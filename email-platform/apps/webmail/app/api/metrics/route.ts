import { metrics } from '@email-platform/observability';

export const dynamic = 'force-dynamic';

/** Prometheus metric names: [a-zA-Z_:][a-zA-Z0-9_:]* */
function promName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_:]/g, '_');
}

/**
 * Prometheus scrape endpoint (text exposition format). Off unless METRICS_ENABLED=true so the
 * production deployment is unchanged until monitoring is explicitly turned on; when enabled it
 * should only ever be reachable from the monitoring network, never through the public proxy.
 */
export async function GET(): Promise<Response> {
  if (process.env.METRICS_ENABLED !== 'true') {
    return new Response('metrics disabled', { status: 404 });
  }

  const mem = process.memoryUsage();
  const lines: string[] = [
    '# TYPE process_uptime_seconds gauge',
    `process_uptime_seconds ${process.uptime()}`,
    '# TYPE process_resident_memory_bytes gauge',
    `process_resident_memory_bytes ${mem.rss}`,
    '# TYPE nodejs_heap_used_bytes gauge',
    `nodejs_heap_used_bytes ${mem.heapUsed}`,
  ];
  for (const [name, value] of Object.entries(metrics.snapshot())) {
    const metric = `mailbox_${promName(name)}`;
    lines.push(`# TYPE ${metric} counter`, `${metric} ${value}`);
  }

  return new Response(lines.join('\n') + '\n', {
    headers: { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' },
  });
}
