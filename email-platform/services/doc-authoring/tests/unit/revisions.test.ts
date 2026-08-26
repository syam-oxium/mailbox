import { describe, expect, it } from 'vitest';
import {
  createAuthoring,
  MAX_REVISIONS,
  REVISION_INTERVAL_MS,
  SequentialIds,
  type Actor,
  type Block,
  type Clock,
} from '../../src/index';

class TickingClock implements Clock {
  private t = new Date('2026-08-27T10:00:00.000Z');
  now(): Date {
    return this.t;
  }
  advance(ms: number): void {
    this.t = new Date(this.t.getTime() + ms);
  }
}

const OWNER: Actor = { email: 'owner@acme.com' };
const OTHER: Actor = { email: 'other@else.com' };

const text = (id: string, value: string): Block => ({ id, type: 'text', runs: [{ text: value }] });

function setup() {
  const clock = new TickingClock();
  const { service } = createAuthoring({ clock, ids: new SequentialIds() });
  return { service, clock };
}

describe('draft revisions', () => {
  it('snapshots the pre-edit state, at most once per interval', async () => {
    const { service, clock } = setup();
    const doc = await service.createBlank(OWNER, 'Draft');
    await service.updateDocument(OWNER, doc.id, { content: [text('a', 'v1')] });
    // First edit snapshots the (empty) original.
    let current = await service.getDocument(OWNER, doc.id);
    expect(current.revisions).toHaveLength(1);
    expect(current.revisions![0]!.content).toEqual([]);

    // A rapid second edit does NOT add another snapshot.
    await service.updateDocument(OWNER, doc.id, { content: [text('a', 'v2')] });
    current = await service.getDocument(OWNER, doc.id);
    expect(current.revisions).toHaveLength(1);

    // After the interval, the next edit snapshots the pre-edit (v2) state.
    clock.advance(REVISION_INTERVAL_MS + 1000);
    await service.updateDocument(OWNER, doc.id, { content: [text('a', 'v3')] });
    current = await service.getDocument(OWNER, doc.id);
    expect(current.revisions).toHaveLength(2);
    expect(current.revisions![1]!.content).toEqual([text('a', 'v2')]);
  });

  it('restore is append-only: snapshots the head, replaces state, labels the head', async () => {
    const { service, clock } = setup();
    const doc = await service.createBlank(OWNER, 'Draft');
    await service.updateDocument(OWNER, doc.id, {
      content: [text('a', 'old')],
      title: 'Old title',
    });
    clock.advance(REVISION_INTERVAL_MS + 1000);
    await service.updateDocument(OWNER, doc.id, {
      content: [text('a', 'new')],
      title: 'New title',
    });

    let current = await service.getDocument(OWNER, doc.id);
    const target = current.revisions![1]!; // the pre-'new' snapshot (old content)
    expect(target.content).toEqual([text('a', 'old')]);

    const restored = await service.restoreRevision(OWNER, doc.id, target.at);
    expect(restored.title).toBe('Old title');
    expect(restored.content).toEqual([text('a', 'old')]);
    expect(restored.restoredFrom).toBe(target.at);
    // The pre-restore head was snapshotted — nothing lost.
    const last = restored.revisions![restored.revisions!.length - 1]!;
    expect(last.content).toEqual([text('a', 'new')]);
    expect(last.restoredFrom).toBe(target.at);

    // The next edit clears the restored-from label.
    clock.advance(1000);
    const edited = await service.updateDocument(OWNER, doc.id, { title: 'Edited again' });
    expect(edited.restoredFrom).toBeUndefined();
  });

  it('rejects restores by non-owners, on sent docs, and of unknown revisions', async () => {
    const { service, clock } = setup();
    const doc = await service.createBlank(OWNER, 'Draft');
    await service.updateDocument(OWNER, doc.id, { content: [text('a', 'x')] });
    const current = await service.getDocument(OWNER, doc.id);
    const at = current.revisions![0]!.at;
    await expect(service.restoreRevision(OTHER, doc.id, at)).rejects.toThrow();
    await expect(service.restoreRevision(OWNER, doc.id, '2001-01-01T00:00:00Z')).rejects.toThrow(
      /no longer exists/,
    );
    clock.advance(1000);
    await service.markSent(OWNER, doc.id, 'doc-x');
    await expect(service.restoreRevision(OWNER, doc.id, at)).rejects.toThrow(/no longer/);
  });

  it('caps the history by count', async () => {
    const { service, clock } = setup();
    const doc = await service.createBlank(OWNER, 'Draft');
    for (let i = 0; i < MAX_REVISIONS + 8; i++) {
      await service.updateDocument(OWNER, doc.id, { content: [text('a', `v${i}`)] });
      clock.advance(REVISION_INTERVAL_MS + 1000);
    }
    const current = await service.getDocument(OWNER, doc.id);
    expect(current.revisions!.length).toBeLessThanOrEqual(MAX_REVISIONS);
    // Newest snapshots survive.
    const last = current.revisions![current.revisions!.length - 1]!;
    expect(last.content[0]).toMatchObject({ type: 'text' });
  });

  it('sheds oldest snapshots when the serialized history exceeds the byte budget', async () => {
    const { service, clock } = setup();
    const doc = await service.createBlank(OWNER, 'Draft');
    // ~450 KB per snapshot, built from bounded runs (MAX_TEXT_LENGTH is 20k per run).
    const bigDoc = (round: number): Block[] =>
      Array.from({ length: 30 }, (_, i) => text(`b${i}`, `${round}-${'x'.repeat(15_000)}`));
    for (let i = 0; i < 4; i++) {
      await service.updateDocument(OWNER, doc.id, { content: bigDoc(i) });
      clock.advance(REVISION_INTERVAL_MS + 1000);
    }
    const current = await service.getDocument(OWNER, doc.id);
    const total = JSON.stringify(current.revisions).length;
    expect(total).toBeLessThanOrEqual(1_100_000);
    expect(current.revisions!.length).toBeGreaterThan(0);
  });
});
