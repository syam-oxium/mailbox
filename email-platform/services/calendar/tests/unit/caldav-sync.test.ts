import { describe, it, expect } from 'vitest';
import { computeSync, defaultSyncCapabilities } from '../../src/domain/caldav-sync';

describe('CalDAV incremental sync (SYS-CAL-006)', () => {
  const server = {
    ctag: 'v3',
    resources: [
      { href: '/cal/1.ics', etag: 'a2' },
      { href: '/cal/3.ics', etag: 'c1' },
    ],
  };

  it('reports up-to-date when ctags match', () => {
    const r = computeSync('v3', server.resources, server);
    expect(r.upToDate).toBe(true);
    expect(r.changed).toHaveLength(0);
  });

  it('returns changed + removed resources for a stale client', () => {
    const client = [
      { href: '/cal/1.ics', etag: 'a1' }, // changed (a1 -> a2)
      { href: '/cal/2.ics', etag: 'b1' }, // removed on server
    ];
    const r = computeSync('v2', client, server);
    expect(r.upToDate).toBe(false);
    expect(r.changed.map((c) => c.href)).toEqual(['/cal/1.ics', '/cal/3.ics']);
    expect(r.removedHrefs).toEqual(['/cal/2.ics']);
    expect(r.newCtag).toBe('v3');
  });

  it('advertises verified desktop clients and mobile availability', () => {
    const caps = defaultSyncCapabilities();
    expect(caps.caldav).toBe(true);
    expect(caps.mobile).toBe(true);
    expect(caps.verifiedDesktopClients.length).toBeGreaterThan(0);
  });
});
