import { describe, it, expect, vi, beforeEach } from 'vitest';

// sendMail must hydrate any selected company documents (orgDocIds) from the identity store, copy
// their bytes into the attachment blob store, and include them as attachments on the sent message.

const sendComposed = vi.fn(async (_input: { attachments?: unknown[] }) => ({ id: 'sent-1' }));
const put = vi.fn(async (_bytes: Uint8Array, meta: { filename: string; contentType: string }) => ({
  id: `blob-${meta.filename}`,
  size: 12,
  sha256: 'deadbeef',
}));
const organizationForDomain = vi.fn(async (_domain: string) => ({ id: 'org-acme', name: 'Acme' }));
const getOrgDocument = vi.fn(async (id: string, withinOrgId?: string) => {
  if (id === 'doc-1' && withinOrgId === 'org-acme') {
    return {
      meta: { id, filename: 'profile.pdf', contentType: 'application/pdf', sizeBytes: 12 },
      bytes: new Uint8Array([1, 2, 3]),
    };
  }
  return null;
});

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@email-platform/observability', () => ({
  metrics: { counter: () => ({ inc: vi.fn() }) },
}));
vi.mock('@app/lib/session', () => ({ getActor: () => ({ email: 'me@acme.com' }) }));
vi.mock('@app/lib/platform', () => ({
  platform: {
    mailbox: {
      sendComposed: (input: unknown) => sendComposed(input as { attachments?: unknown[] }),
    },
    blobs: {
      put: (bytes: Uint8Array, meta: { filename: string; contentType: string }) => put(bytes, meta),
      delete: vi.fn(async () => {}),
    },
    identity: {
      service: {
        getOrgDocument: (id: string, withinOrgId?: string) => getOrgDocument(id, withinOrgId),
        organizationForDomain: (domain: string) => organizationForDomain(domain),
      },
    },
  },
}));

import { sendMail } from '@app/lib/mail-actions';

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, v);
  return fd;
}

describe('sendMail attaches selected company documents (orgDocIds)', () => {
  beforeEach(() => {
    sendComposed.mockClear();
    put.mockClear();
    getOrgDocument.mockClear();
    organizationForDomain.mockClear();
  });

  it('hydrates the org-doc bytes into a blob and includes it as an attachment', async () => {
    const res = await sendMail(
      { ok: false },
      form({ to: 'x@y.com', subject: 'Hi', body: '<p>hi</p>', orgDocIds: 'doc-1' }),
    );
    expect(res.ok).toBe(true);
    // Scoped to the SENDER'S organisation, resolved from their mail domain.
    expect(organizationForDomain).toHaveBeenCalledWith('acme.com');
    expect(getOrgDocument).toHaveBeenCalledWith('doc-1', 'org-acme');
    expect(put).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0]![0]).toEqual(new Uint8Array([1, 2, 3]));

    const attachments = sendComposed.mock.calls[0]![0].attachments as { filename: string }[];
    expect(attachments).toHaveLength(1);
    expect(attachments[0]!.filename).toBe('profile.pdf');
  });

  it('skips a company document that no longer exists', async () => {
    const res = await sendMail(
      { ok: false },
      form({ to: 'x@y.com', subject: 'Hi', body: '<p>hi</p>', orgDocIds: 'doc-missing' }),
    );
    expect(res.ok).toBe(true);
    expect(put).not.toHaveBeenCalled();
    expect(sendComposed.mock.calls[0]![0].attachments).toBeUndefined();
  });

  it('skips a document that belongs to another organisation (cross-tenant isolation)', async () => {
    organizationForDomain.mockResolvedValueOnce({ id: 'org-other', name: 'Other' });
    const res = await sendMail(
      { ok: false },
      form({ to: 'x@y.com', subject: 'Hi', body: '<p>hi</p>', orgDocIds: 'doc-1' }),
    );
    expect(res.ok).toBe(true);
    expect(getOrgDocument).toHaveBeenCalledWith('doc-1', 'org-other');
    expect(put).not.toHaveBeenCalled();
    expect(sendComposed.mock.calls[0]![0].attachments).toBeUndefined();
  });

  it('fails closed when the sender organisation cannot be resolved', async () => {
    organizationForDomain.mockRejectedValueOnce(new Error('identity store down'));
    const res = await sendMail(
      { ok: false },
      form({ to: 'x@y.com', subject: 'Hi', body: '<p>hi</p>', orgDocIds: 'doc-1' }),
    );
    expect(res.ok).toBe(true);
    expect(getOrgDocument).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it('does not touch the identity store when no company documents are selected', async () => {
    await sendMail({ ok: false }, form({ to: 'x@y.com', subject: 'Hi', body: '<p>hi</p>' }));
    expect(getOrgDocument).not.toHaveBeenCalled();
  });
});
