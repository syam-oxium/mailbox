import { describe, it, expect } from 'vitest';
import { createMailbox, SequentialIds } from '../../src/index';
import {
  resolveSignature,
  DEFAULT_SETTINGS,
  type MailboxSettings,
} from '../../src/domain/settings';

function setup() {
  return createMailbox({ ids: new SequentialIds(), owner: 'me@acme.com' });
}

describe('signatures / CRUD (SYS-MBX-007)', () => {
  it('creates signatures with generated ids and makes the first one the default', async () => {
    const { service, repo } = setup();
    const first = await service.createSignature({ name: 'Work', html: '<p>Best, Ada</p>' });
    const second = await service.createSignature({
      name: 'Personal',
      html: '<p>xoxo</p>',
      fromAddresses: ['ada@home.com'],
    });

    expect(first.id).not.toBe(second.id); // deterministic-but-unique ids (no Date.now/Math.random)
    const settings = await repo.getSettings();
    expect(settings.signatures).toHaveLength(2);
    expect(settings.defaultSignatureId).toBe(first.id); // first created becomes default
    expect(settings.signatures[1]!.fromAddresses).toEqual(['ada@home.com']);
  });

  it('updates a signature immutably and rejects unknown ids', async () => {
    const { service, repo } = setup();
    const sig = await service.createSignature({ name: 'Work', html: '<p>v1</p>' });
    const updated = await service.updateSignature(sig.id, {
      html: '<p>v2</p>',
      name: '  Renamed  ',
    });
    expect(updated.html).toBe('<p>v2</p>');
    expect(updated.name).toBe('Renamed');
    expect((await repo.getSettings()).signatures[0]!.html).toBe('<p>v2</p>');
    await expect(service.updateSignature('nope', { html: 'x' })).rejects.toThrow();
  });

  it('deletes a signature and re-homes the default', async () => {
    const { service, repo } = setup();
    const a = await service.createSignature({ name: 'A', html: '<p>a</p>' });
    const b = await service.createSignature({ name: 'B', html: '<p>b</p>' });
    await service.setDefaultSignature(a.id);
    await service.deleteSignature(a.id);
    const settings = await repo.getSettings();
    expect(settings.signatures).toHaveLength(1);
    expect(settings.defaultSignatureId).toBe(b.id); // default fell to the remaining signature
  });

  it('sets and clears the default, rejecting unknown ids', async () => {
    const { service, repo } = setup();
    const a = await service.createSignature({ name: 'A', html: '<p>a</p>' });
    await service.setDefaultSignature(null);
    expect((await repo.getSettings()).defaultSignatureId).toBeNull();
    await service.setDefaultSignature(a.id);
    expect((await repo.getSettings()).defaultSignatureId).toBe(a.id);
    await expect(service.setDefaultSignature('nope')).rejects.toThrow();
  });
});

describe('resolveSignature (pure)', () => {
  const base: MailboxSettings = {
    ...DEFAULT_SETTINGS,
    signatures: [
      { id: 's1', name: 'Default', html: '<p>default</p>', fromAddresses: [] },
      { id: 's2', name: 'Sales', html: '<p>sales</p>', fromAddresses: ['sales@acme.com'] },
    ],
    defaultSignatureId: 's1',
  };

  it('matches by from-address before falling back to the default', () => {
    expect(resolveSignature(base, 'sales@acme.com')?.id).toBe('s2');
    expect(resolveSignature(base, 'SALES@ACME.COM')?.id).toBe('s2'); // case-insensitive
    expect(resolveSignature(base, 'unknown@x.com')?.id).toBe('s1'); // default
    expect(resolveSignature(base)?.id).toBe('s1'); // no address → default
  });

  it('returns null when there is no default and no address match', () => {
    expect(resolveSignature({ ...base, defaultSignatureId: null }, 'unknown@x.com')).toBeNull();
  });

  it('migrates a legacy signatureHtml as an implicit default when no managed signatures exist', () => {
    const legacy: MailboxSettings = {
      ...DEFAULT_SETTINGS,
      signatureHtml: '<p>Legacy, Sam</p>',
    };
    const resolved = resolveSignature(legacy);
    expect(resolved?.html).toBe('<p>Legacy, Sam</p>');
    expect(resolved?.id).toBe('legacy');
  });

  it('ignores the legacy signatureHtml once managed signatures exist', () => {
    const both: MailboxSettings = { ...base, signatureHtml: '<p>Legacy</p>' };
    expect(resolveSignature(both)?.id).toBe('s1'); // managed default wins over legacy
  });
});
