import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createLibrary,
  FileLibraryItemRepo,
  itemPreview,
  MAX_ITEMS_PER_OWNER,
  MAX_PREVIEW_LENGTH,
  SequentialIds,
  type Actor,
  type Block,
  type Clock,
  type LibraryItem,
} from '../../src/index';

/** Advances one second per read so updatedAt ordering is observable. */
class TickingClock implements Clock {
  private t = new Date('2026-07-14T10:00:00.000Z').getTime();
  now(): Date {
    this.t += 1000;
    return new Date(this.t);
  }
}

const OWNER: Actor = { email: 'owner@acme.com' };
const OTHER: Actor = { email: 'other@else.com' };
const ADMIN: Actor = { email: 'admin@acme.com', canManageAll: true };

const CONTENT: Block[] = [
  { id: 'h', type: 'heading', level: 2, runs: [{ text: 'About us' }] },
  { id: 't', type: 'text', runs: [{ text: 'We build for ' }, { variable: 'Client.Co' }] },
];

function setup() {
  return createLibrary({ clock: new TickingClock(), ids: new SequentialIds() });
}

describe('library items', () => {
  it('saves an item with a trimmed name and a plain-text preview', async () => {
    const { service } = setup();
    const item = await service.saveItem(OWNER, { name: '  About us  ', content: CONTENT });
    expect(item.name).toBe('About us');
    expect(item.ownerId).toBe('owner@acme.com');
    expect(item.preview).toContain('About us');
    expect(item.preview).toContain('[Client.Co]');
  });

  it('rejects a blank name, an over-long name and malformed content', async () => {
    const { service } = setup();
    await expect(service.saveItem(OWNER, { name: '   ', content: CONTENT })).rejects.toThrow(
      /name/,
    );
    await expect(
      service.saveItem(OWNER, { name: 'x'.repeat(121), content: CONTENT }),
    ).rejects.toThrow(/120/);
    const forged = [{ id: 'z', type: 'nope' }] as unknown as Block[];
    await expect(service.saveItem(OWNER, { name: 'Bad', content: forged })).rejects.toThrow(
      /invalid document content/,
    );
  });

  it('stores a deep copy — mutating the source array never reaches the item', async () => {
    const { service } = setup();
    const source = structuredClone(CONTENT);
    const item = await service.saveItem(OWNER, { name: 'Copy', content: source });
    (source[0] as { runs: unknown[] }).runs = [];
    const fresh = await service.getItem(OWNER, item.id);
    expect((fresh.content[0] as { runs: unknown[] }).runs).toHaveLength(1);
  });

  it('caps the preview length and skips non-text blocks', () => {
    const long: Block[] = [
      { id: 'd', type: 'divider' },
      { id: 't', type: 'text', runs: [{ text: 'a'.repeat(500) }] },
    ];
    const preview = itemPreview(long);
    expect(preview.length).toBeLessThanOrEqual(MAX_PREVIEW_LENGTH);
    expect(preview.startsWith('a')).toBe(true);
    expect(itemPreview([{ id: 'd', type: 'divider' }])).toBe('');
  });

  it('scopes items to their owner; the admin override sees any', async () => {
    const { service } = setup();
    const item = await service.saveItem(OWNER, { name: 'Mine', content: CONTENT });
    expect(await service.listItems(OTHER)).toEqual([]);
    await expect(service.getItem(OTHER, item.id)).rejects.toThrow(/not found/);
    await expect(service.deleteItem(OTHER, item.id)).rejects.toThrow(/not found/);
    expect(await service.getItem(ADMIN, item.id)).toMatchObject({ id: item.id });
    await service.deleteItem(OWNER, item.id);
    await expect(service.getItem(OWNER, item.id)).rejects.toThrow(/not found/);
  });

  it('lists newest first', async () => {
    const { service } = setup();
    await service.saveItem(OWNER, { name: 'First', content: CONTENT });
    await service.saveItem(OWNER, { name: 'Second', content: CONTENT });
    await service.saveItem(OWNER, { name: 'Third', content: CONTENT });
    expect((await service.listItems(OWNER)).map((i) => i.name)).toEqual([
      'Third',
      'Second',
      'First',
    ]);
  });

  it('enforces the per-owner cap without limiting other owners', async () => {
    const { service } = setup();
    for (let i = 0; i < MAX_ITEMS_PER_OWNER; i++) {
      await service.saveItem(OWNER, { name: `Item ${i}`, content: [] });
    }
    await expect(service.saveItem(OWNER, { name: 'One too many', content: [] })).rejects.toThrow(
      /at most/,
    );
    await expect(service.saveItem(OTHER, { name: 'Fine', content: [] })).resolves.toMatchObject({
      name: 'Fine',
    });
  });
});

describe('file store', () => {
  it('round-trips items and scopes by owner across instances', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'authoring-test-'));
    const item: LibraryItem = {
      id: 'lib-1',
      ownerId: 'owner@acme.com',
      name: 'About us',
      content: CONTENT,
      preview: 'About us',
      createdAt: '2026-07-14T10:00:00.000Z',
      updatedAt: '2026-07-14T10:00:00.000Z',
    };
    await new FileLibraryItemRepo(dir).save(item);
    const again = new FileLibraryItemRepo(dir);
    expect(await again.get('lib-1')).toMatchObject({ name: 'About us' });
    expect((await again.listByOwner('owner@acme.com')).map((i) => i.id)).toEqual(['lib-1']);
    expect(await again.listByOwner('nobody@x.com')).toEqual([]);
    await again.delete('lib-1');
    expect(await new FileLibraryItemRepo(dir).get('lib-1')).toBeNull();
  });

  it('backs the service across instances (save in one, read in another)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'authoring-test-'));
    const first = createLibrary({ items: new FileLibraryItemRepo(dir) });
    const saved = await first.service.saveItem(OWNER, { name: 'Durable', content: CONTENT });
    const second = createLibrary({ items: new FileLibraryItemRepo(dir) });
    expect(await second.service.getItem(OWNER, saved.id)).toMatchObject({ name: 'Durable' });
  });
});
