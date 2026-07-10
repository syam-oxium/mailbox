import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  FileAuditLog,
  FileDocumentBlobStore,
  FileDocumentRepo,
  FileRsaSealer,
  FileSignatureRequestRepo,
  PdfLibStamper,
  sha256Hex,
  verifySeal,
  type DocumentRecord,
  type SignatureRequest,
} from '../../src/index';

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'documents-test-'));
}

const DOC: DocumentRecord = {
  id: 'doc-1',
  title: 'MSA',
  ownerId: 'owner@acme.com',
  createdAt: '2026-07-10T10:00:00.000Z',
  updatedAt: '2026-07-10T10:00:00.000Z',
  versions: [
    {
      version: 1,
      blobId: 'docblob_x',
      filename: 'msa.pdf',
      contentType: 'application/pdf',
      size: 3,
      sha256: 'abc',
      uploadedBy: 'owner@acme.com',
      uploadedAt: '2026-07-10T10:00:00.000Z',
    },
  ],
  shares: [
    {
      email: 'peer@acme.com',
      role: 'viewer',
      addedBy: 'owner@acme.com',
      addedAt: '2026-07-10T10:00:00.000Z',
    },
  ],
  lock: null,
  approval: null,
};

describe('file store adapters', () => {
  it('round-trips documents across instances (fresh hydrate)', async () => {
    const dir = tmp();
    await new FileDocumentRepo(dir).save(DOC);
    const again = new FileDocumentRepo(dir);
    expect(await again.get('doc-1')).toMatchObject({ title: 'MSA' });
    expect((await again.listFor('peer@acme.com')).map((d) => d.id)).toEqual(['doc-1']);
    expect(await again.listFor('nobody@acme.com')).toEqual([]);
    await again.delete('doc-1');
    expect(await new FileDocumentRepo(dir).get('doc-1')).toBeNull();
  });

  it('round-trips signature requests and finds signers by token', async () => {
    const dir = tmp();
    const request: SignatureRequest = {
      id: 'sigreq-1',
      documentId: 'doc-1',
      version: 1,
      title: 'MSA',
      createdBy: 'owner@acme.com',
      createdAt: '2026-07-10T10:00:00.000Z',
      linkBase: 'https://mail.acme.com',
      status: 'pending',
      signers: [
        { email: 'a@x.com', order: 1, token: 'tok-a', status: 'pending' },
        { email: 'b@x.com', order: 2, token: 'tok-b', status: 'waiting' },
      ],
    };
    await new FileSignatureRequestRepo(dir).save(request);
    const again = new FileSignatureRequestRepo(dir);
    const found = await again.getByToken('tok-b');
    expect(found?.signer.email).toBe('b@x.com');
    expect((await again.listByDocument('doc-1')).length).toBe(1);
  });

  it('appends audit events durably', async () => {
    const dir = tmp();
    const log = new FileAuditLog(dir);
    await log.append({ id: 'aud-1', documentId: 'doc-1', at: 't', actor: 'a', action: 'created' });
    await log.append({ id: 'aud-2', documentId: 'doc-1', at: 't', actor: 'a', action: 'locked' });
    expect((await new FileAuditLog(dir).listByDocument('doc-1')).map((e) => e.id)).toEqual([
      'aud-1',
      'aud-2',
    ]);
  });
});

describe('file blob store', () => {
  it('stores and retrieves bytes with metadata and validates ids', async () => {
    const store = new FileDocumentBlobStore(tmp());
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const put = await store.put(bytes, { contentType: 'application/pdf', filename: 'a.pdf' });
    expect(put.sha256).toBe(sha256Hex(bytes));
    const got = await store.get(put.id);
    expect(got?.filename).toBe('a.pdf');
    expect([...(got?.bytes ?? [])]).toEqual([1, 2, 3, 4]);
    // traversal-shaped or unknown ids never touch the filesystem
    expect(await store.get('../etc/passwd')).toBeNull();
    expect(await store.get('docblob_missing')).toBeNull();
    await store.delete(put.id);
    expect(await store.get(put.id)).toBeNull();
  });
});

describe('rsa sealer', () => {
  it('persists one platform key and seals verifiably across instances', async () => {
    const dir = tmp();
    const seal1 = await new FileRsaSealer(dir).seal('cafe01');
    const seal2 = await new FileRsaSealer(dir).seal('cafe01');
    expect(seal1.publicKeyPem).toBe(seal2.publicKeyPem); // same key file reused
    expect(verifySeal(seal1, 'cafe01')).toBe(true);
    expect(verifySeal(seal1, 'cafe02')).toBe(false);
  });
});

describe('pdf stamper', () => {
  it('appends a certificate page listing every signer', async () => {
    const source = await PDFDocument.create();
    source.addPage([595, 842]);
    const bytes = new Uint8Array(await source.save());

    const stamped = await new PdfLibStamper().appendCertificate(bytes, {
      documentTitle: 'MSA contract',
      documentSha256: 'ab'.repeat(32),
      requestId: 'sigreq-1',
      completedAt: '2026-07-10T10:00:00.000Z',
      signers: [
        {
          name: 'Alice',
          email: 'alice@ext.com',
          signedAt: 't1',
          typedName: 'Alice A',
          ip: '1.2.3.4',
        },
        { name: 'Bob', email: 'bob@ext.com', signedAt: 't2', typedName: 'Bob B' },
      ],
    });
    const result = await PDFDocument.load(stamped);
    expect(result.getPageCount()).toBe(2);
  });

  it('paginates when many signers overflow one page', async () => {
    const source = await PDFDocument.create();
    source.addPage([595, 842]);
    const bytes = new Uint8Array(await source.save());
    const signers = Array.from({ length: 12 }, (_, i) => ({
      name: `Signer ${i + 1}`,
      email: `s${i + 1}@x.com`,
      signedAt: 't',
      typedName: `Signer ${i + 1}`,
    }));
    const stamped = await new PdfLibStamper().appendCertificate(bytes, {
      documentTitle: 'Big envelope',
      documentSha256: 'ab'.repeat(32),
      requestId: 'sigreq-2',
      completedAt: 't',
      signers,
    });
    const result = await PDFDocument.load(stamped);
    expect(result.getPageCount()).toBeGreaterThan(2);
  });

  it('survives non-Latin signer names and titles (WinAnsi-safe fallback)', async () => {
    const source = await PDFDocument.create();
    source.addPage([595, 842]);
    const bytes = new Uint8Array(await source.save());
    const stamped = await new PdfLibStamper().appendCertificate(bytes, {
      documentTitle: '業務委託契約書 — “final”',
      documentSha256: 'ab'.repeat(32),
      requestId: 'sigreq-3',
      completedAt: 't',
      signers: [
        { name: '田中太郎', email: 'tanaka@例え.jp', signedAt: 't', typedName: '田中太郎 🖊️' },
        { name: 'Пётр Иванов', email: 'petr@x.ru', signedAt: 't', typedName: 'Пётр' },
        { name: 'José García', email: 'jose@x.es', signedAt: 't', typedName: 'José' },
      ],
    });
    const result = await PDFDocument.load(stamped);
    expect(result.getPageCount()).toBe(2);
  });

  it('rejects bytes that are not a PDF', async () => {
    await expect(
      new PdfLibStamper().appendCertificate(new Uint8Array([1, 2, 3]), {
        documentTitle: 'x',
        documentSha256: 'ab',
        requestId: 'r',
        completedAt: 't',
        signers: [],
      }),
    ).rejects.toThrow(/not a readable PDF/);
  });
});
