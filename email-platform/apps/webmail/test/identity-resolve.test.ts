import { describe, it, expect, vi, beforeEach } from 'vitest';

// resolveIdentity must resolve the ORGANISATION THROUGH THE SENDER'S MAIL DOMAIN (multi-org), and
// every lookup is best-effort: a broken identity store degrades to email-derived fallbacks.

const listUsers = vi.fn(async (): Promise<unknown[]> => []);
const organizationForDomain = vi.fn(async (_domain: string): Promise<unknown> => ({
  id: 'org-acme',
  name: 'Acme Corp',
  website: 'https://acme.com',
  signatureTemplate: '<p>Best, {{name}}</p>',
  documents: [{ id: 'doc-1', filename: 'cert.pdf', contentType: 'application/pdf', sizeBytes: 9 }],
  createdAt: '2026-01-01T00:00:00.000Z',
}));

vi.mock('@app/lib/platform', () => ({
  platform: {
    identity: {
      service: {
        listUsers: () => listUsers(),
        organizationForDomain: (domain: string) => organizationForDomain(domain),
      },
    },
  },
}));

import { resolveIdentity } from '@app/lib/identity';

describe('resolveIdentity (org identity follows the mail domain)', () => {
  beforeEach(() => {
    listUsers.mockClear();
    organizationForDomain.mockClear();
  });

  it("resolves the organisation via the sender's domain and flattens its profile", async () => {
    const identity = await resolveIdentity('Jane@Acme.com');
    expect(organizationForDomain).toHaveBeenCalledWith('acme.com');
    expect(identity.orgName).toBe('Acme Corp');
    expect(identity.orgWebsite).toBe('https://acme.com');
    expect(identity.orgSignatureTemplate).toBe('<p>Best, {{name}}</p>');
    expect(identity.documents).toEqual([{ id: 'doc-1', filename: 'cert.pdf', size: 9 }]);
  });

  it('degrades to empty org fields when the identity store is unavailable', async () => {
    listUsers.mockRejectedValueOnce(new Error('store down'));
    organizationForDomain.mockRejectedValueOnce(new Error('store down'));
    const identity = await resolveIdentity('jane@acme.com');
    expect(identity.orgName).toBe('');
    expect(identity.orgSignatureTemplate).toBe('');
    expect(identity.documents).toEqual([]);
    // Name falls back to something derived from the email, never blank.
    expect(identity.name).not.toBe('');
  });

  it('an email without a domain part still resolves (empty-domain lookup, default org)', async () => {
    await resolveIdentity('nodomain');
    expect(organizationForDomain).toHaveBeenCalledWith('');
  });
});
