import { describe, it, expect, vi, beforeEach } from 'vitest';

const updateOrganization = vi.fn(async (..._a: unknown[]) => ({}));
const createOrganization = vi.fn(async (..._a: unknown[]) => ({ id: 'org-new' }));
const updateWelcomeSettings = vi.fn(async (..._a: unknown[]) => ({}));
const deleteOrganization = vi.fn(async (..._a: unknown[]) => {});
const assignDomainOrganization = vi.fn(async (..._a: unknown[]) => ({ domain: 'x.com' }));
const startDomainVerificationSvc = vi.fn(async (..._a: unknown[]) => ({
  domain: 'x.com',
  orgId: 'org-globex',
  token: 'TOK123',
  status: 'pending',
  verifiedAt: null,
  dkim: { selector: 's', publicKey: 'PUB', privateKey: 'PRIV' },
}));
const addOrgDocument = vi.fn(async (..._a: unknown[]) => ({ id: 'doc-1' }));
const removeOrgDocument = vi.fn(async (..._a: unknown[]) => {});
let actor: { userId: string; email: string } | null = { userId: 'u1', email: 'jane@acme.com' };

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@app/lib/session', () => ({
  getActor: () => actor,
  setSessionCookie: vi.fn(),
  clearSessionCookie: vi.fn(),
}));
vi.mock('@app/lib/platform', () => ({
  platform: {
    identity: {
      service: {
        updateOrganization: (...a: unknown[]) => updateOrganization(...a),
        createOrganization: (...a: unknown[]) => createOrganization(...a),
        updateWelcomeSettings: (...a: unknown[]) => updateWelcomeSettings(...a),
        deleteOrganization: (...a: unknown[]) => deleteOrganization(...a),
        assignDomainOrganization: (...a: unknown[]) => assignDomainOrganization(...a),
        startDomainVerification: (...a: unknown[]) => startDomainVerificationSvc(...a),
        addOrgDocument: (...a: unknown[]) => addOrgDocument(...a),
        removeOrgDocument: (...a: unknown[]) => removeOrgDocument(...a),
      },
    },
  },
}));

import { redirect } from 'next/navigation';
import {
  createOrganisation,
  deleteOrganisation,
  moveDomain,
  startDomainVerification,
  updateWelcomeEmail,
  updateOrg,
  uploadOrgDocument,
  deleteOrgDocument,
} from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';

function form(fields: Record<string, string | File>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe('organisation actions', () => {
  beforeEach(() => {
    updateOrganization.mockClear();
    createOrganization.mockClear();
    updateWelcomeSettings.mockClear();
    deleteOrganization.mockClear();
    assignDomainOrganization.mockClear();
    startDomainVerificationSvc.mockClear();
    vi.mocked(redirect).mockClear();
    addOrgDocument.mockClear();
    removeOrgDocument.mockClear();
    actor = { userId: 'u1', email: 'jane@acme.com' };
  });

  describe('createOrganisation', () => {
    it('rejects a blank name', async () => {
      const result = await createOrganisation(EMPTY_RESULT, form({ name: '   ' }));
      expect(result.ok).toBe(false);
      expect(createOrganization).not.toHaveBeenCalled();
    });

    it('creates the organisation and redirects into its settings page', async () => {
      await createOrganisation(EMPTY_RESULT, form({ name: '  Globex  ', website: 'globex.com' }));
      expect(createOrganization).toHaveBeenCalledWith(actor, {
        name: 'Globex',
        website: 'globex.com',
      });
      expect(redirect).toHaveBeenCalledWith('/organisation/org-new');
    });

    it('refuses when there is no authenticated actor', async () => {
      actor = null;
      const result = await createOrganisation(EMPTY_RESULT, form({ name: 'Globex' }));
      expect(result.ok).toBe(false);
      expect(createOrganization).not.toHaveBeenCalled();
    });
  });

  describe('deleteOrganisation', () => {
    it('rejects a missing organisation reference', async () => {
      const result = await deleteOrganisation(EMPTY_RESULT, form({}));
      expect(result.ok).toBe(false);
      expect(deleteOrganization).not.toHaveBeenCalled();
    });

    it('deletes and redirects back to the organisations list', async () => {
      await deleteOrganisation(EMPTY_RESULT, form({ orgId: 'org-globex' }));
      expect(deleteOrganization).toHaveBeenCalledWith(actor, 'org-globex');
      expect(redirect).toHaveBeenCalledWith('/organisation');
    });

    it('surfaces a service refusal (e.g. domains still assigned) without redirecting', async () => {
      deleteOrganization.mockRejectedValueOnce(new Error('This organisation still has 1 domain'));
      const result = await deleteOrganisation(EMPTY_RESULT, form({ orgId: 'org-globex' }));
      expect(result.ok).toBe(false);
      expect(result.message).toContain('still has 1 domain');
      expect(redirect).not.toHaveBeenCalled();
    });

    it('refuses when there is no authenticated actor', async () => {
      actor = null;
      const result = await deleteOrganisation(EMPTY_RESULT, form({ orgId: 'org-globex' }));
      expect(result.ok).toBe(false);
      expect(deleteOrganization).not.toHaveBeenCalled();
    });
  });

  describe('moveDomain', () => {
    it('rejects a missing domain or organisation reference', async () => {
      expect((await moveDomain(EMPTY_RESULT, form({ domain: 'x.com' }))).ok).toBe(false);
      expect((await moveDomain(EMPTY_RESULT, form({ orgId: 'org-globex' }))).ok).toBe(false);
      expect(assignDomainOrganization).not.toHaveBeenCalled();
    });

    it('moves the domain through the identity service', async () => {
      const result = await moveDomain(EMPTY_RESULT, form({ domain: 'x.com', orgId: 'org-globex' }));
      expect(result.ok).toBe(true);
      expect(assignDomainOrganization).toHaveBeenCalledWith(actor, 'x.com', 'org-globex');
    });

    it('refuses when there is no authenticated actor', async () => {
      actor = null;
      const result = await moveDomain(EMPTY_RESULT, form({ domain: 'x.com', orgId: 'o' }));
      expect(result.ok).toBe(false);
      expect(assignDomainOrganization).not.toHaveBeenCalled();
    });
  });

  describe('startDomainVerification (organisation assignment)', () => {
    it('passes the chosen organisation through to the service', async () => {
      const result = await startDomainVerification(
        EMPTY_RESULT,
        form({ domain: 'x.com', orgId: 'org-globex' }),
      );
      expect(result.ok).toBe(true);
      expect(startDomainVerificationSvc).toHaveBeenCalledWith(actor, 'x.com', 'org-globex');
      // Requested org matches the returned registration — no reassignment caveat.
      expect(result.message).not.toContain('already registered');
    });

    it('omits the organisation argument when the field is blank (default org)', async () => {
      await startDomainVerification(EMPTY_RESULT, form({ domain: 'x.com' }));
      expect(startDomainVerificationSvc).toHaveBeenCalledWith(actor, 'x.com');
    });

    it('notes when an already-registered domain keeps its current organisation', async () => {
      // Admin picked org-other, but the (idempotent) service returns the existing org-globex reg.
      const result = await startDomainVerification(
        EMPTY_RESULT,
        form({ domain: 'x.com', orgId: 'org-other' }),
      );
      expect(result.ok).toBe(true);
      expect(result.message).toContain('TOK123');
      expect(result.message).toContain('already registered');
    });
  });

  describe('updateWelcomeEmail', () => {
    it('rejects a missing organisation reference', async () => {
      const result = await updateWelcomeEmail(EMPTY_RESULT, form({ welcomeSubject: 'Hi' }));
      expect(result.ok).toBe(false);
      expect(updateWelcomeSettings).not.toHaveBeenCalled();
    });

    it('saves through the dedicated write path — no org name required (unnamed default org)', async () => {
      const result = await updateWelcomeEmail(
        EMPTY_RESULT,
        form({
          orgId: 'org-default',
          welcomeEnabled: 'on',
          welcomeSubject: 'Hello {{name}}',
          welcomeTemplate: '<p>Custom</p>',
        }),
      );
      expect(result.ok).toBe(true);
      expect(updateWelcomeSettings).toHaveBeenCalledWith(actor, 'org-default', {
        welcomeEnabled: true,
        welcomeSubject: 'Hello {{name}}',
        welcomeTemplate: '<p>Custom</p>',
      });
    });

    it('an unchecked toggle disables the welcome mail', async () => {
      await updateWelcomeEmail(
        EMPTY_RESULT,
        form({ orgId: 'org-default', welcomeSubject: 'x', welcomeTemplate: '<p>x</p>' }),
      );
      const [, , input] = updateWelcomeSettings.mock.calls[0] as [
        unknown,
        string,
        { welcomeEnabled: boolean },
      ];
      expect(input.welcomeEnabled).toBe(false);
    });

    it('sanitises the body and preserves {{variables}}', async () => {
      await updateWelcomeEmail(
        EMPTY_RESULT,
        form({
          orgId: 'org-default',
          welcomeEnabled: 'on',
          welcomeSubject: 's',
          welcomeTemplate: '<p>Hi {{name}}</p><script>alert(1)</script>',
        }),
      );
      const [, , input] = updateWelcomeSettings.mock.calls[0] as [
        unknown,
        string,
        { welcomeTemplate: string },
      ];
      expect(input.welcomeTemplate).not.toContain('<script>');
      expect(input.welcomeTemplate).toContain('{{name}}');
    });

    it("values equal to the platform defaults store as '' so the org keeps following them", async () => {
      const { DEFAULT_WELCOME_SUBJECT, DEFAULT_WELCOME_TEMPLATE } =
        await import('@email-platform/identity-directory');
      await updateWelcomeEmail(
        EMPTY_RESULT,
        form({
          orgId: 'org-default',
          welcomeEnabled: 'on',
          welcomeSubject: DEFAULT_WELCOME_SUBJECT,
          welcomeTemplate: DEFAULT_WELCOME_TEMPLATE,
        }),
      );
      const [, , input] = updateWelcomeSettings.mock.calls[0] as [
        unknown,
        string,
        { welcomeSubject: string; welcomeTemplate: string },
      ];
      expect(input.welcomeSubject).toBe('');
      expect(input.welcomeTemplate).toBe('');
    });
  });

  describe('updateOrg', () => {
    it('rejects a missing organisation reference', async () => {
      const result = await updateOrg(EMPTY_RESULT, form({ name: 'Acme', website: 'acme.com' }));
      expect(result.ok).toBe(false);
      expect(updateOrganization).not.toHaveBeenCalled();
    });

    it('rejects a blank organisation name', async () => {
      const result = await updateOrg(
        EMPTY_RESULT,
        form({ orgId: 'org-default', name: '   ', website: 'acme.com' }),
      );
      expect(result.ok).toBe(false);
      expect(updateOrganization).not.toHaveBeenCalled();
    });

    it('saves the trimmed name and website through the identity service', async () => {
      const result = await updateOrg(
        EMPTY_RESULT,
        form({ orgId: 'org-default', name: '  Acme Inc.  ', website: 'acme.com' }),
      );
      expect(result.ok).toBe(true);
      expect(updateOrganization).toHaveBeenCalledWith(actor, 'org-default', {
        name: 'Acme Inc.',
        website: 'acme.com',
      });
    });

    it('refuses when there is no authenticated actor', async () => {
      actor = null;
      const result = await updateOrg(EMPTY_RESULT, form({ orgId: 'org-default', name: 'Acme' }));
      expect(result.ok).toBe(false);
      expect(updateOrganization).not.toHaveBeenCalled();
    });

    it('omits signatureTemplate entirely when the field is absent (details-only save)', async () => {
      await updateOrg(
        EMPTY_RESULT,
        form({ orgId: 'org-default', name: 'Acme Inc.', website: 'acme.com' }),
      );
      const [, , input] = updateOrganization.mock.calls[0] as [
        unknown,
        string,
        Record<string, unknown>,
      ];
      expect('signatureTemplate' in input).toBe(false);
    });

    it('sanitises and persists the signature template, preserving {{variables}}', async () => {
      const dirty = '<p>Best regards, {{name}}</p><script>alert(1)</script><p>{{designation}}</p>';
      const result = await updateOrg(
        EMPTY_RESULT,
        form({
          orgId: 'org-default',
          name: 'Acme Inc.',
          website: 'acme.com',
          signatureTemplate: dirty,
        }),
      );
      expect(result.ok).toBe(true);
      const [, , input] = updateOrganization.mock.calls[0] as [
        unknown,
        string,
        { name: string; website: string; signatureTemplate: string },
      ];
      // Script is stripped by the sanitiser…
      expect(input.signatureTemplate).not.toContain('<script>');
      // …but the plain-text {{placeholders}} survive intact for later substitution.
      expect(input.signatureTemplate).toContain('{{name}}');
      expect(input.signatureTemplate).toContain('{{designation}}');
      // The other org fields still ride along and are never wiped.
      expect(input.name).toBe('Acme Inc.');
      expect(input.website).toBe('acme.com');
    });
  });

  describe('uploadOrgDocument', () => {
    it('rejects an empty (0-byte) file', async () => {
      const file = new File([], 'empty.pdf', { type: 'application/pdf' });
      const result = await uploadOrgDocument(EMPTY_RESULT, form({ orgId: 'org-default', file }));
      expect(result.ok).toBe(false);
      expect(addOrgDocument).not.toHaveBeenCalled();
    });

    it('rejects a file larger than the 10 MB cap', async () => {
      const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.pdf', {
        type: 'application/pdf',
      });
      const result = await uploadOrgDocument(
        EMPTY_RESULT,
        form({ orgId: 'org-default', file: big }),
      );
      expect(result.ok).toBe(false);
      expect(addOrgDocument).not.toHaveBeenCalled();
    });

    it('reads the file bytes and forwards filename + content type', async () => {
      const file = new File([new Uint8Array([1, 2, 3, 4])], 'cert.pdf', {
        type: 'application/pdf',
      });
      const result = await uploadOrgDocument(EMPTY_RESULT, form({ orgId: 'org-default', file }));
      expect(result.ok).toBe(true);
      expect(addOrgDocument).toHaveBeenCalledTimes(1);
      const [, , input] = addOrgDocument.mock.calls[0] as [
        unknown,
        string,
        { filename: string; contentType: string; bytes: Uint8Array },
      ];
      expect(input.filename).toBe('cert.pdf');
      expect(input.contentType).toBe('application/pdf');
      expect(Array.from(input.bytes)).toEqual([1, 2, 3, 4]);
    });
  });

  describe('deleteOrgDocument', () => {
    it('removes the document by id', async () => {
      const result = await deleteOrgDocument('org-default', 'doc-1');
      expect(result.ok).toBe(true);
      expect(removeOrgDocument).toHaveBeenCalledWith(actor, 'org-default', 'doc-1');
    });

    it('refuses when there is no authenticated actor', async () => {
      actor = null;
      const result = await deleteOrgDocument('org-default', 'doc-1');
      expect(result.ok).toBe(false);
      expect(removeOrgDocument).not.toHaveBeenCalled();
    });
  });
});
