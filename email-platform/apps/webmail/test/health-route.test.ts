// @vitest-environment node
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GET } from '@app/app/api/health/route';

/**
 * The health probe backs the container healthcheck, so its two answers have to be right: 200 while
 * the durable data volume is reachable, 503 when it is not. A probe that always says "ok" is worse
 * than none — it converts a broken deployment into a green dashboard.
 */
const original = process.env.IDENTITY_STORE_DIR;
let dir: string;

beforeEach(async () => {
  dir = join(tmpdir(), `ep-health-${process.pid}-${Math.round(process.uptime() * 1e6)}`);
  await fs.mkdir(dir, { recursive: true });
  process.env.IDENTITY_STORE_DIR = dir;
});

afterEach(async () => {
  if (original === undefined) delete process.env.IDENTITY_STORE_DIR;
  else process.env.IDENTITY_STORE_DIR = original;
  await fs.rm(dir, { recursive: true, force: true });
});

describe('GET /api/health', () => {
  it('reports ok while the data directory is reachable', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = (await res.json()) as { status: string; service: string; uptimeSeconds: number };
    expect(body.status).toBe('ok');
    expect(body.service).toBe('webmail');
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });

  it('reports 503 when the data volume is gone — the failure a restart policy cannot see', async () => {
    await fs.rm(dir, { recursive: true, force: true });
    const res = await GET();
    expect(res.status).toBe(503);
    const body = (await res.json()) as { status: string; reason: string };
    expect(body.status).toBe('unhealthy');
    expect(body.reason).toMatch(/data directory/);
  });

  it('leaks nothing about the deployment beyond liveness', async () => {
    const body = (await (await GET()).json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(
      ['release', 'service', 'status', 'uptimeSeconds'].sort(),
    );
  });
});
