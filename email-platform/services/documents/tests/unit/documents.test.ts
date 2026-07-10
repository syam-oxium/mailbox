import { describe, expect, it } from 'vitest';
import {
  CapturingNotifier,
  createDocuments,
  PdfLibStamper,
  SequentialIds,
  verifySeal,
  type Clock,
  type DocumentActor,
} from '../../src/index';

class FixedClock implements Clock {
  private t = new Date('2026-07-10T10:00:00.000Z');
  now(): Date {
    return this.t;
  }
  tick(): void {
    this.t = new Date(this.t.getTime() + 1000);
  }
}

/** Deterministic tokens for tests. */
class TestTokens {
  private n = 0;
  mint(): string {
    this.n += 1;
    return `token-${this.n}`;
  }
}

const OWNER: DocumentActor = { email: 'owner@acme.com' };
const EDITOR: DocumentActor = { email: 'editor@acme.com' };
const VIEWER: DocumentActor = { email: 'viewer@acme.com' };
const STRANGER: DocumentActor = { email: 'stranger@else.com' };
const ADMIN: DocumentActor = { email: 'admin@acme.com', canManageAll: true };

const PDF_BYTES = new TextEncoder().encode('%PDF-1.4\n%test-fixture');
const PDF = { filename: 'contract.pdf', contentType: 'application/pdf', bytes: PDF_BYTES };

function setup() {
  const notifier = new CapturingNotifier();
  const clock = new FixedClock();
  const { service } = createDocuments({
    notifier,
    clock,
    ids: new SequentialIds(),
    tokens: new TestTokens(),
  });
  return { service, notifier, clock };
}

async function createDoc(service: ReturnType<typeof setup>['service']) {
  return service.createDocument(OWNER, 'MSA contract', PDF);
}

describe('doc control', () => {
  it('creates a document with version 1 and an audit event', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    expect(doc.versions).toHaveLength(1);
    expect(doc.versions[0]).toMatchObject({
      version: 1,
      filename: 'contract.pdf',
      uploadedBy: 'owner@acme.com',
    });
    const detail = await service.getDocument(OWNER, doc.id);
    expect(detail.audit.map((e) => e.action)).toContain('created');
  });

  it('adds versions with increasing numbers and resets a stale approval', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    await service.requestApproval(OWNER, doc.id, ['boss@acme.com']);
    const updated = await service.addVersion(OWNER, doc.id, PDF);
    expect(updated.versions.map((v) => v.version)).toEqual([1, 2]);
    expect(updated.approval).toBeNull();
  });

  it('rejects a file labeled PDF whose bytes are not a PDF', async () => {
    const { service } = setup();
    await expect(
      service.createDocument(OWNER, 'Fake', {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
        bytes: new Uint8Array([1, 2, 3]),
      }),
    ).rejects.toThrow(/not a PDF/);
  });

  it('enforces view/edit/manage rights through shares', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    await expect(service.getDocument(STRANGER, doc.id)).rejects.toThrow(/not found/);
    await service.share(OWNER, doc.id, EDITOR.email, 'editor');
    await service.share(OWNER, doc.id, VIEWER.email, 'viewer');
    await expect(service.addVersion(VIEWER, doc.id, PDF)).rejects.toThrow(/cannot edit/);
    await service.addVersion(EDITOR, doc.id, PDF);
    await expect(service.share(EDITOR, doc.id, STRANGER.email, 'viewer')).rejects.toThrow(/owner/);
    // admin override
    await service.share(ADMIN, doc.id, STRANGER.email, 'viewer');
    const listed = await service.listDocuments(STRANGER);
    expect(listed.map((d) => d.id)).toContain(doc.id);
  });

  it('blocks new versions while another user holds the lock', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    await service.share(OWNER, doc.id, EDITOR.email, 'editor');
    await service.lock(EDITOR, doc.id);
    await expect(service.addVersion(OWNER, doc.id, PDF)).rejects.toThrow(/checked out/);
    await service.addVersion(EDITOR, doc.id, PDF); // holder is fine
    await expect(service.unlock(VIEWER, doc.id)).rejects.toThrow();
    await service.unlock(OWNER, doc.id); // owner force-release
    await service.addVersion(OWNER, doc.id, PDF);
  });

  it('deletes only when no signature request is pending', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }],
      linkBase: 'https://mail.acme.com',
    });
    await expect(service.deleteDocument(OWNER, doc.id)).rejects.toThrow(/cancel/i);
  });
});

describe('approval workflow', () => {
  it('routes approvers in order and settles on the last approval', async () => {
    const { service, notifier } = setup();
    const doc = await createDoc(service);
    await service.requestApproval(
      OWNER,
      doc.id,
      ['first@acme.com', 'second@acme.com'],
      'please review',
    );
    expect(notifier.sent.at(-1)).toMatchObject({ to: ['first@acme.com'] });
    // out of turn
    await expect(
      service.decideApproval({ email: 'second@acme.com' }, doc.id, 'approved'),
    ).rejects.toThrow(/turn/);
    await service.decideApproval({ email: 'first@acme.com' }, doc.id, 'approved');
    expect(notifier.sent.at(-1)).toMatchObject({ to: ['second@acme.com'] });
    const settled = await service.decideApproval(
      { email: 'second@acme.com' },
      doc.id,
      'approved',
      'lgtm',
    );
    expect(settled.approval?.status).toBe('approved');
    expect(notifier.sent.at(-1)).toMatchObject({ to: ['owner@acme.com'] });
  });

  it('a listed approver can view the document without being shared on it', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    const approver = { email: 'outside-approver@acme.com' };
    await expect(service.getDocument(approver, doc.id)).rejects.toThrow(/not found/);
    await service.requestApproval(OWNER, doc.id, [approver.email]);
    const detail = await service.getDocument(approver, doc.id);
    expect(detail.document.id).toBe(doc.id);
    await service.decideApproval(approver, doc.id, 'approved');
  });

  it('a single rejection rejects the flow and blocks signature requests', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    await service.requestApproval(OWNER, doc.id, ['first@acme.com']);
    await service.decideApproval({ email: 'first@acme.com' }, doc.id, 'rejected', 'wrong numbers');
    await expect(
      service.createSignatureRequest(OWNER, doc.id, {
        signers: [{ email: 'a@x.com' }],
        linkBase: 'https://mail.acme.com',
      }),
    ).rejects.toThrow(/rejected/);
  });
});

describe('signing', () => {
  it('rejects non-PDF documents', async () => {
    const { service } = setup();
    const doc = await service.createDocument(OWNER, 'Sheet', {
      filename: 'x.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      bytes: new Uint8Array([1]),
    });
    await expect(
      service.createSignatureRequest(OWNER, doc.id, {
        signers: [{ email: 'a@x.com' }],
        linkBase: 'https://mail.acme.com',
      }),
    ).rejects.toThrow(/PDF/);
  });

  it('walks signers sequentially, seals on completion and notifies everyone', async () => {
    const { service, notifier } = setup();
    const doc = await createDoc(service);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [
        { email: 'alice@ext.com', name: 'Alice' },
        { email: 'bob@ext.com', name: 'Bob' },
      ],
      message: 'Please sign by Friday',
      linkBase: 'https://mail.acme.com',
    });
    // only the first signer is invited
    expect(notifier.sent.at(-1)).toMatchObject({ to: ['alice@ext.com'] });
    expect(notifier.sent.at(-1)?.html).toContain(`/sign/${request.signers[0]!.token}`);

    // Bob cannot jump the queue
    await expect(
      service.signByToken(request.signers[1]!.token, { typedName: 'Bob B' }),
    ).rejects.toThrow(/turn/);

    // viewing marks viewedAt once and is audited
    const view = await service.viewByToken(request.signers[0]!.token);
    expect(view.isActive).toBe(true);
    expect(view.signer.viewedAt).toBeTruthy();

    const afterAlice = await service.signByToken(request.signers[0]!.token, {
      typedName: 'Alice A',
      signatureImage: `data:image/png;base64,${Buffer.from('png').toString('base64')}`,
      ip: '1.2.3.4',
    });
    expect(afterAlice.status).toBe('pending');
    expect(notifier.sent.at(-1)).toMatchObject({ to: ['bob@ext.com'] });

    const done = await service.signByToken(request.signers[1]!.token, { typedName: 'Bob B' });
    expect(done.status).toBe('completed');
    expect(done.completed).toBeTruthy();
    // the seal verifies against the final bytes' hash
    expect(verifySeal(done.completed!.seal, done.completed!.sha256)).toBe(true);
    expect(verifySeal(done.completed!.seal, 'deadbeef')).toBe(false);
    // completion mail to both signers + the creator
    const recipients = notifier.sent.slice(-3).flatMap((m) => m.to);
    expect(recipients).toEqual(
      expect.arrayContaining(['alice@ext.com', 'bob@ext.com', 'owner@acme.com']),
    );
    // token download now serves the sealed file
    const blob = await service.getTokenDocumentBytes(request.signers[0]!.token);
    expect(blob.contentType).toBe('application/pdf');
    // authed download works for the owner
    const signedBlob = await service.getSignedBytes(OWNER, doc.id, request.id);
    expect(signedBlob.filename).toContain('signed');
    // audit chain
    const detail = await service.getDocument(OWNER, doc.id);
    const actions = detail.audit.map((e) => e.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'signature_requested',
        'signature_viewed',
        'signed',
        'completed_sealed',
      ]),
    );
  });

  it('decline settles the envelope and tells the requester', async () => {
    const { service, notifier } = setup();
    const doc = await createDoc(service);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'alice@ext.com' }],
      linkBase: 'https://mail.acme.com',
    });
    const declined = await service.declineByToken(request.signers[0]!.token, 'not authorized');
    expect(declined.status).toBe('declined');
    expect(notifier.sent.at(-1)).toMatchObject({ to: ['owner@acme.com'] });
    await expect(
      service.signByToken(request.signers[0]!.token, { typedName: 'Alice' }),
    ).rejects.toThrow(/declined/);
  });

  it('cancel notifies pending signers and blocks further signing', async () => {
    const { service, notifier } = setup();
    const doc = await createDoc(service);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'alice@ext.com' }],
      linkBase: 'https://mail.acme.com',
    });
    await service.cancelSignatureRequest(OWNER, doc.id, request.id);
    expect(notifier.sent.at(-1)).toMatchObject({ to: ['alice@ext.com'] });
    await expect(
      service.signByToken(request.signers[0]!.token, { typedName: 'Alice' }),
    ).rejects.toThrow(/cancelled/);
  });

  it('only one signature request can be out at a time', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }],
      linkBase: 'https://mail.acme.com',
    });
    await expect(
      service.createSignatureRequest(OWNER, doc.id, {
        signers: [{ email: 'b@x.com' }],
        linkBase: 'https://mail.acme.com',
      }),
    ).rejects.toThrow(/already out/);
  });

  it('validates drawn signature images', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }],
      linkBase: 'https://mail.acme.com',
    });
    await expect(
      service.signByToken(request.signers[0]!.token, {
        typedName: 'A',
        signatureImage: 'data:image/svg+xml;base64,xxxx',
      }),
    ).rejects.toThrow(/PNG/);
    await expect(
      service.signByToken(request.signers[0]!.token, {
        typedName: 'A',
        signatureImage: `data:image/png;base64,${'x'.repeat(250 * 1024)}`,
      }),
    ).rejects.toThrow(/too large/);
  });

  it('rejects unknown tokens', async () => {
    const { service } = setup();
    await expect(service.viewByToken('nope')).rejects.toThrow(/invalid/);
    await expect(service.signByToken('nope', { typedName: 'X' })).rejects.toThrow(/invalid/);
  });

  it('a cancelled envelope token no longer serves the document', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }],
      linkBase: 'https://mail.acme.com',
    });
    const token = request.signers[0]!.token;
    expect((await service.getTokenDocumentBytes(token)).contentType).toBe('application/pdf');
    await service.cancelSignatureRequest(OWNER, doc.id, request.id);
    await expect(service.getTokenDocumentBytes(token)).rejects.toThrow(/invalid/);
  });

  it('rejects a linkBase that is not a bare http(s) origin', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    for (const bad of [
      'https://mail.acme.com/path',
      'https://evil.com">…',
      'javascript://x',
      'not-a-url',
    ]) {
      await expect(
        service.createSignatureRequest(OWNER, doc.id, {
          signers: [{ email: 'a@x.com' }],
          linkBase: bad,
        }),
      ).rejects.toThrow(/invalid link base/);
    }
  });

  it('caps an envelope at 10 signers', async () => {
    const { service } = setup();
    const doc = await createDoc(service);
    await expect(
      service.createSignatureRequest(OWNER, doc.id, {
        signers: Array.from({ length: 11 }, (_, i) => ({ email: `s${i}@x.com` })),
        linkBase: 'https://mail.acme.com',
      }),
    ).rejects.toThrow(/at most 10/);
  });

  it('keeps the envelope pending with finalizeError when sealing fails, then owner retries', async () => {
    const notifier = new CapturingNotifier();
    let failures = 1;
    const flakyStamper = {
      async appendCertificate(pdf: Uint8Array): Promise<Uint8Array> {
        if (failures > 0) {
          failures -= 1;
          throw new Error('stamper exploded');
        }
        return pdf;
      },
      async assertReadable(): Promise<void> {},
    };
    const { service } = createDocuments({
      notifier,
      clock: new FixedClock(),
      ids: new SequentialIds(),
      tokens: new TestTokens(),
      stamper: flakyStamper,
    });
    const doc = await createDoc(service);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }],
      linkBase: 'https://mail.acme.com',
    });
    // The last signer's SIGNING succeeds even though sealing fails.
    const afterSign = await service.signByToken(request.signers[0]!.token, { typedName: 'A' });
    expect(afterSign.status).toBe('pending');
    expect(afterSign.finalizeError).toContain('stamper exploded');
    expect(afterSign.signers[0]!.status).toBe('signed');
    // The creator is told sealing needs attention.
    expect(notifier.sent.at(-1)).toMatchObject({ to: ['owner@acme.com'] });
    expect(notifier.sent.at(-1)?.subject).toContain('sealing failed');
    // (Once finalizeError is set, cancel is allowed as an escape hatch — covered by its own test.)
    // Only the owner may retry; retry completes and clears the error.
    await expect(service.retryFinalize(STRANGER, doc.id, request.id)).rejects.toThrow();
    const completed = await service.retryFinalize(OWNER, doc.id, request.id);
    expect(completed.status).toBe('completed');
    expect(completed.finalizeError).toBeUndefined();
    expect(verifySeal(completed.completed!.seal, completed.completed!.sha256)).toBe(true);
    // Retrying an already-completed envelope is a no-op.
    const again = await service.retryFinalize(OWNER, doc.id, request.id);
    expect(again.status).toBe('completed');
  });

  it('a post-commit notification failure never reverts a completed envelope', async () => {
    // Notifier that dies on every completion email — AFTER finalize's commit point.
    const notifier = new CapturingNotifier();
    const explosive = {
      sent: notifier.sent,
      async send(mail: (typeof notifier.sent)[number]): Promise<void> {
        if (mail.subject.startsWith('Completed:')) throw new Error('smtp down');
        await notifier.send(mail);
      },
    };
    const { service } = createDocuments({
      notifier: explosive,
      clock: new FixedClock(),
      ids: new SequentialIds(),
      tokens: new TestTokens(),
    });
    const doc = await createDoc(service);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }],
      linkBase: 'https://mail.acme.com',
    });
    const done = await service.signByToken(request.signers[0]!.token, { typedName: 'A' });
    expect(done.status).toBe('completed');
    expect(done.finalizeError).toBeUndefined();
    // and the persisted record agrees — no stale pending snapshot clobbered the commit
    const persisted = await service.getSignedBytes(OWNER, doc.id, request.id);
    expect(persisted.contentType).toBe('application/pdf');
  });

  it('a corrupt PDF that passes the magic sniff is rejected at envelope creation', async () => {
    const { service } = createDocuments({
      clock: new FixedClock(),
      ids: new SequentialIds(),
      tokens: new TestTokens(),
      stamper: new PdfLibStamper(),
    });
    const doc = await service.createDocument(OWNER, 'Corrupt', {
      filename: 'corrupt.pdf',
      contentType: 'application/pdf',
      bytes: new TextEncoder().encode('%PDF-1.4\nnot actually parseable'),
    });
    await expect(
      service.createSignatureRequest(OWNER, doc.id, {
        signers: [{ email: 'a@x.com' }],
        linkBase: 'https://mail.acme.com',
      }),
    ).rejects.toThrow(/not a readable PDF/);
  });

  it('cancel becomes available once sealing has failed (escape hatch)', async () => {
    const alwaysFailing = {
      async appendCertificate(): Promise<Uint8Array> {
        throw new Error('unsealable');
      },
      async assertReadable(): Promise<void> {},
    };
    const { service } = createDocuments({
      clock: new FixedClock(),
      ids: new SequentialIds(),
      tokens: new TestTokens(),
      stamper: alwaysFailing,
    });
    const doc = await createDoc(service);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }],
      linkBase: 'https://mail.acme.com',
    });
    const stuck = await service.signByToken(request.signers[0]!.token, { typedName: 'A' });
    expect(stuck.finalizeError).toContain('unsealable');
    const cancelled = await service.cancelSignatureRequest(OWNER, doc.id, request.id);
    expect(cancelled.status).toBe('cancelled');
    // and the document is no longer wedged — it can be deleted
    await service.deleteDocument(OWNER, doc.id);
  });

  it('a double-submitted final signature finalizes exactly once', async () => {
    const { service, notifier } = setup();
    const doc = await createDoc(service);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }],
      linkBase: 'https://mail.acme.com',
    });
    const token = request.signers[0]!.token;
    const results = await Promise.allSettled([
      service.signByToken(token, { typedName: 'A' }),
      service.signByToken(token, { typedName: 'A' }),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason.message).toMatch(
      /already (fully )?signed/,
    );
    // exactly ONE completion notification set: invite + signer completion + creator completion
    const completions = notifier.sent.filter((m) => m.subject.startsWith('Completed:'));
    expect(completions).toHaveLength(2); // one to the signer, one to the creator
  });
});
