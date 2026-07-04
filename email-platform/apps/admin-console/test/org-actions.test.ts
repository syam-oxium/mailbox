import { describe, it, expect, vi, beforeEach } from 'vitest';

const updateOrganization = vi.fn(async (..._a: unknown[]) => ({}));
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
        addOrgDocument: (...a: unknown[]) => addOrgDocument(...a),
        removeOrgDocument: (...a: unknown[]) => removeOrgDocument(...a),
      },
    },
  },
}));

import { updateOrg, uploadOrgDocument, deleteOrgDocument } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';

function form(fields: Record<string, string | File>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe('organisation actions', () => {
  beforeEach(() => {
    updateOrganization.mockClear();
    addOrgDocument.mockClear();
    removeOrgDocument.mockClear();
    actor = { userId: 'u1', email: 'jane@acme.com' };
  });

  describe('updateOrg', () => {
    it('rejects a blank organisation name', async () => {
      const result = await updateOrg(EMPTY_RESULT, form({ name: '   ', website: 'acme.com' }));
      expect(result.ok).toBe(false);
      expect(updateOrganization).not.toHaveBeenCalled();
    });

    it('saves the trimmed name and website through the identity service', async () => {
      const result = await updateOrg(
        EMPTY_RESULT,
        form({ name: '  Acme Inc.  ', website: 'acme.com' }),
      );
      expect(result.ok).toBe(true);
      expect(updateOrganization).toHaveBeenCalledWith(actor, {
        name: 'Acme Inc.',
        website: 'acme.com',
      });
    });

    it('refuses when there is no authenticated actor', async () => {
      actor = null;
      const result = await updateOrg(EMPTY_RESULT, form({ name: 'Acme' }));
      expect(result.ok).toBe(false);
      expect(updateOrganization).not.toHaveBeenCalled();
    });

    it('omits signatureTemplate entirely when the field is absent (details-only save)', async () => {
      await updateOrg(EMPTY_RESULT, form({ name: 'Acme Inc.', website: 'acme.com' }));
      const [, input] = updateOrganization.mock.calls[0] as [unknown, Record<string, unknown>];
      expect('signatureTemplate' in input).toBe(false);
    });

    it('sanitises and persists the signature template, preserving {{variables}}', async () => {
      const dirty = '<p>Best regards, {{name}}</p><script>alert(1)</script><p>{{designation}}</p>';
      const result = await updateOrg(
        EMPTY_RESULT,
        form({ name: 'Acme Inc.', website: 'acme.com', signatureTemplate: dirty }),
      );
      expect(result.ok).toBe(true);
      const [, input] = updateOrganization.mock.calls[0] as [
        unknown,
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
      const result = await uploadOrgDocument(EMPTY_RESULT, form({ file }));
      expect(result.ok).toBe(false);
      expect(addOrgDocument).not.toHaveBeenCalled();
    });

    it('rejects a file larger than the 10 MB cap', async () => {
      const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.pdf', {
        type: 'application/pdf',
      });
      const result = await uploadOrgDocument(EMPTY_RESULT, form({ file: big }));
      expect(result.ok).toBe(false);
      expect(addOrgDocument).not.toHaveBeenCalled();
    });

    it('reads the file bytes and forwards filename + content type', async () => {
      const file = new File([new Uint8Array([1, 2, 3, 4])], 'cert.pdf', {
        type: 'application/pdf',
      });
      const result = await uploadOrgDocument(EMPTY_RESULT, form({ file }));
      expect(result.ok).toBe(true);
      expect(addOrgDocument).toHaveBeenCalledTimes(1);
      const [, input] = addOrgDocument.mock.calls[0] as [
        unknown,
        { filename: string; contentType: string; bytes: Uint8Array },
      ];
      expect(input.filename).toBe('cert.pdf');
      expect(input.contentType).toBe('application/pdf');
      expect(Array.from(input.bytes)).toEqual([1, 2, 3, 4]);
    });
  });

  describe('deleteOrgDocument', () => {
    it('removes the document by id', async () => {
      const result = await deleteOrgDocument('doc-1');
      expect(result.ok).toBe(true);
      expect(removeOrgDocument).toHaveBeenCalledWith(actor, 'doc-1');
    });

    it('refuses when there is no authenticated actor', async () => {
      actor = null;
      const result = await deleteOrgDocument('doc-1');
      expect(result.ok).toBe(false);
      expect(removeOrgDocument).not.toHaveBeenCalled();
    });
  });
});
