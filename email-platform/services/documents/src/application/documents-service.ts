import {
  ConflictError,
  NotFoundError,
  PermissionDeniedError,
  ValidationError,
} from '@email-platform/domain-core';
import {
  canEdit,
  canManage,
  canView,
  currentVersion,
  lockBlocks,
  normalizeEmail,
  shareFor,
  versionOf,
  type DocumentActor,
  type DocumentRecord,
  type DocumentVersion,
  type ShareRole,
} from '../domain/document';
import {
  applyDecision,
  currentApprover,
  startApproval,
  type ApprovalDecision,
} from '../domain/approval';
import {
  activeSigner,
  allSigned,
  applyDecline,
  applySignature,
  createSigners,
  assertExpiresInDays,
  assertReminderSettings,
  reminderDue,
  type ReminderSettings,
  type SignatureData,
  type SignatureRequest,
  type Signer,
  type SignerFieldSpec,
} from '../domain/signature';
import type { AuditAction, AuditEvent } from '../domain/audit';
import type {
  AuditLog,
  Clock,
  DocumentBlobStore,
  DocumentRepo,
  IdGenerator,
  Notifier,
  PdfStamper,
  Sealer,
  SignatureRequestRepo,
  StoredBlob,
  TokenMinter,
} from '../ports/outbound/repositories';

export interface DocumentsDeps {
  repo: DocumentRepo;
  requests: SignatureRequestRepo;
  audit: AuditLog;
  blobs: DocumentBlobStore;
  clock: Clock;
  ids: IdGenerator;
  tokens: TokenMinter;
  notifier: Notifier;
  stamper: PdfStamper;
  sealer: Sealer;
}

export interface FileInput {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
  note?: string;
}

/** Everything the detail page needs in one call. */
export interface DocumentDetail {
  document: DocumentRecord;
  audit: AuditEvent[];
  requests: SignatureRequest[];
}

/** What the public /sign/<token> page may see. */
export interface TokenView {
  request: SignatureRequest;
  signer: Signer;
  isActive: boolean;
}

const MAX_SIGNATURE_IMAGE_BYTES = 200 * 1024;
const SIGNATURE_IMAGE_PREFIX = 'data:image/png;base64,';
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

/** HTML-escape for the notification templates — attribute-safe (quotes included). */
function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isPdfBytes(bytes: Uint8Array): boolean {
  return PDF_MAGIC.every((b, i) => bytes[i] === b);
}

/** The claimed content type, normalized (lowercased, parameters dropped). */
function baseContentType(contentType: string): string {
  return contentType.split(';')[0]?.trim().toLowerCase() ?? '';
}

export class DocumentsService {
  /**
   * Per-document write serialization. Every mutating use-case is a whole-record
   * read→modify→save against the JSON stores, so two in-flight requests for the SAME document
   * would otherwise both read the pre-mutation snapshot and the loser's write would silently
   * clobber the winner's (double-finalize, cancel reverting a completed envelope, a decided
   * approval dropping a concurrently-added version). One service instance per process (the
   * platform singleton) makes an in-process chain sufficient — same single-writer assumption the
   * file stores already make.
   */
  private readonly chains = new Map<string, Promise<unknown>>();

  constructor(private readonly deps: DocumentsDeps) {}

  private serialized<T>(documentId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.chains.get(documentId) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    this.chains.set(documentId, tail);
    void tail.then(() => {
      if (this.chains.get(documentId) === tail) this.chains.delete(documentId);
    });
    return run;
  }

  // ── Doc control ────────────────────────────────────────────────────────────

  async createDocument(
    actor: DocumentActor,
    title: string,
    file: FileInput,
  ): Promise<DocumentRecord> {
    const cleanTitle = title.trim() || file.filename.trim();
    if (!cleanTitle) throw new ValidationError('a document needs a title');
    this.assertUploadable(file);
    const now = this.deps.clock.now().toISOString();
    const owner = normalizeEmail(actor.email);
    const stored = await this.deps.blobs.put(file.bytes, {
      contentType: file.contentType,
      filename: file.filename,
    });
    const doc: DocumentRecord = {
      id: this.deps.ids.next('doc'),
      title: cleanTitle,
      ownerId: owner,
      createdAt: now,
      updatedAt: now,
      versions: [
        {
          version: 1,
          blobId: stored.id,
          filename: file.filename,
          contentType: file.contentType,
          size: stored.size,
          sha256: stored.sha256,
          uploadedBy: owner,
          uploadedAt: now,
          note: file.note?.trim() || undefined,
        },
      ],
      shares: [],
      lock: null,
      approval: null,
    };
    await this.deps.repo.save(doc);
    await this.record(doc.id, owner, 'created', `"${cleanTitle}" (${file.filename})`);
    return doc;
  }

  addVersion(actor: DocumentActor, documentId: string, file: FileInput): Promise<DocumentRecord> {
    return this.serialized(documentId, () => this.addVersionLocked(actor, documentId, file));
  }

  private async addVersionLocked(
    actor: DocumentActor,
    documentId: string,
    file: FileInput,
  ): Promise<DocumentRecord> {
    const doc = await this.requireDocument(documentId);
    if (!canEdit(doc, actor)) throw new PermissionDeniedError('you cannot edit this document');
    if (lockBlocks(doc, actor)) {
      throw new ConflictError(`checked out by ${doc.lock?.heldBy} — ask them to check it in`);
    }
    this.assertUploadable(file);
    const now = this.deps.clock.now().toISOString();
    const editor = normalizeEmail(actor.email);
    const stored = await this.deps.blobs.put(file.bytes, {
      contentType: file.contentType,
      filename: file.filename,
    });
    const version: DocumentVersion = {
      version: currentVersion(doc).version + 1,
      blobId: stored.id,
      filename: file.filename,
      contentType: file.contentType,
      size: stored.size,
      sha256: stored.sha256,
      uploadedBy: editor,
      uploadedAt: now,
      note: file.note?.trim() || undefined,
    };
    const updated: DocumentRecord = {
      ...doc,
      versions: [...doc.versions, version],
      updatedAt: now,
      // A new revision supersedes the current approval — it approved older bytes.
      approval: null,
    };
    await this.deps.repo.save(updated);
    await this.record(
      documentId,
      editor,
      'version_added',
      `v${version.version} (${file.filename})`,
    );
    return updated;
  }

  renameDocument(actor: DocumentActor, documentId: string, title: string): Promise<DocumentRecord> {
    return this.serialized(documentId, async () => {
      const doc = await this.requireDocument(documentId);
      if (!canEdit(doc, actor)) throw new PermissionDeniedError('you cannot edit this document');
      const cleanTitle = title.trim();
      if (!cleanTitle) throw new ValidationError('a document needs a title');
      const updated = { ...doc, title: cleanTitle, updatedAt: this.deps.clock.now().toISOString() };
      await this.deps.repo.save(updated);
      await this.record(documentId, actor.email, 'renamed', `to "${cleanTitle}"`);
      return updated;
    });
  }

  deleteDocument(actor: DocumentActor, documentId: string): Promise<void> {
    return this.serialized(documentId, () => this.deleteDocumentLocked(actor, documentId));
  }

  private async deleteDocumentLocked(actor: DocumentActor, documentId: string): Promise<void> {
    const doc = await this.requireDocument(documentId);
    if (!canManage(doc, actor))
      throw new PermissionDeniedError('only the owner can delete this document');
    const requests = await this.deps.requests.listByDocument(documentId);
    if (requests.some((r) => r.status === 'pending')) {
      throw new ConflictError('cancel the pending signature request before deleting');
    }
    for (const v of doc.versions) await this.deps.blobs.delete(v.blobId);
    for (const r of requests) {
      if (r.completed) await this.deps.blobs.delete(r.completed.blobId);
    }
    await this.deps.repo.delete(documentId);
    await this.record(documentId, actor.email, 'deleted', `"${doc.title}"`);
  }

  /** Owned + shared, most recently updated first. */
  async listDocuments(actor: DocumentActor): Promise<DocumentRecord[]> {
    const all = await this.deps.repo.listFor(normalizeEmail(actor.email));
    return [...all].sort(
      (a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id),
    );
  }

  async getDocument(actor: DocumentActor, documentId: string): Promise<DocumentDetail> {
    const doc = await this.requireDocument(documentId);
    if (!canView(doc, actor)) throw new NotFoundError(`document ${documentId} not found`);
    const [audit, requests] = await Promise.all([
      this.deps.audit.listByDocument(documentId),
      this.deps.requests.listByDocument(documentId),
    ]);
    return {
      document: doc,
      audit: [...audit].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)),
      requests: [...requests].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  }

  async getVersionBytes(
    actor: DocumentActor,
    documentId: string,
    version: number,
  ): Promise<StoredBlob> {
    const doc = await this.requireDocument(documentId);
    if (!canView(doc, actor)) throw new NotFoundError(`document ${documentId} not found`);
    const v = versionOf(doc, version);
    if (!v) throw new NotFoundError(`version ${version} not found`);
    const blob = await this.deps.blobs.get(v.blobId);
    if (!blob) throw new NotFoundError('stored file is missing');
    return blob;
  }

  // ── Sharing & locking ──────────────────────────────────────────────────────

  share(
    actor: DocumentActor,
    documentId: string,
    email: string,
    role: ShareRole,
  ): Promise<DocumentRecord> {
    return this.serialized(documentId, () => this.shareLocked(actor, documentId, email, role));
  }

  private async shareLocked(
    actor: DocumentActor,
    documentId: string,
    email: string,
    role: ShareRole,
  ): Promise<DocumentRecord> {
    const doc = await this.requireDocument(documentId);
    if (!canManage(doc, actor))
      throw new PermissionDeniedError('only the owner can share this document');
    const target = normalizeEmail(email);
    if (!target || !target.includes('@'))
      throw new ValidationError('enter a valid email to share with');
    if (target === doc.ownerId) throw new ValidationError('the owner already has full access');
    const now = this.deps.clock.now().toISOString();
    const existing = shareFor(doc, target);
    const shares = existing
      ? doc.shares.map((s) => (s.email === target ? { ...s, role } : s))
      : [
          ...doc.shares,
          { email: target, role, addedBy: normalizeEmail(actor.email), addedAt: now },
        ];
    const updated = { ...doc, shares, updatedAt: now };
    await this.deps.repo.save(updated);
    await this.record(documentId, actor.email, 'shared', `${target} as ${role}`);
    return updated;
  }

  unshare(actor: DocumentActor, documentId: string, email: string): Promise<DocumentRecord> {
    return this.serialized(documentId, () => this.unshareLocked(actor, documentId, email));
  }

  private async unshareLocked(
    actor: DocumentActor,
    documentId: string,
    email: string,
  ): Promise<DocumentRecord> {
    const doc = await this.requireDocument(documentId);
    if (!canManage(doc, actor))
      throw new PermissionDeniedError('only the owner can change sharing');
    const target = normalizeEmail(email);
    if (!shareFor(doc, target)) throw new NotFoundError(`${target} does not have access`);
    const updated = {
      ...doc,
      shares: doc.shares.filter((s) => s.email !== target),
      updatedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.save(updated);
    await this.record(documentId, actor.email, 'unshared', target);
    return updated;
  }

  lock(actor: DocumentActor, documentId: string): Promise<DocumentRecord> {
    return this.serialized(documentId, () => this.lockLocked(actor, documentId));
  }

  private async lockLocked(actor: DocumentActor, documentId: string): Promise<DocumentRecord> {
    const doc = await this.requireDocument(documentId);
    if (!canEdit(doc, actor)) throw new PermissionDeniedError('you cannot check out this document');
    if (doc.lock) {
      throw new ConflictError(
        doc.lock.heldBy === normalizeEmail(actor.email)
          ? 'you already have this document checked out'
          : `already checked out by ${doc.lock.heldBy}`,
      );
    }
    const now = this.deps.clock.now().toISOString();
    const updated: DocumentRecord = {
      ...doc,
      lock: { heldBy: normalizeEmail(actor.email), acquiredAt: now },
      updatedAt: now,
    };
    await this.deps.repo.save(updated);
    await this.record(documentId, actor.email, 'locked');
    return updated;
  }

  unlock(actor: DocumentActor, documentId: string): Promise<DocumentRecord> {
    return this.serialized(documentId, () => this.unlockLocked(actor, documentId));
  }

  private async unlockLocked(actor: DocumentActor, documentId: string): Promise<DocumentRecord> {
    const doc = await this.requireDocument(documentId);
    if (!doc.lock) throw new ConflictError('this document is not checked out');
    const holder = doc.lock.heldBy === normalizeEmail(actor.email);
    if (!holder && !canManage(doc, actor)) {
      throw new PermissionDeniedError(`checked out by ${doc.lock.heldBy}`);
    }
    const now = this.deps.clock.now().toISOString();
    const updated: DocumentRecord = { ...doc, lock: null, updatedAt: now };
    await this.deps.repo.save(updated);
    await this.record(
      documentId,
      actor.email,
      'unlocked',
      holder ? undefined : 'released by owner',
    );
    return updated;
  }

  // ── Approval workflow ──────────────────────────────────────────────────────

  requestApproval(
    actor: DocumentActor,
    documentId: string,
    approvers: string[],
    message?: string,
  ): Promise<DocumentRecord> {
    return this.serialized(documentId, () =>
      this.requestApprovalLocked(actor, documentId, approvers, message),
    );
  }

  private async requestApprovalLocked(
    actor: DocumentActor,
    documentId: string,
    approvers: string[],
    message?: string,
  ): Promise<DocumentRecord> {
    const doc = await this.requireDocument(documentId);
    if (!canManage(doc, actor))
      throw new PermissionDeniedError('only the owner can request approval');
    if (doc.approval?.status === 'pending') {
      throw new ConflictError('an approval is already in progress');
    }
    const now = this.deps.clock.now().toISOString();
    const flow = startApproval({
      id: this.deps.ids.next('apr'),
      requestedBy: actor.email,
      approvers,
      version: currentVersion(doc).version,
      message,
      at: now,
    });
    const updated = { ...doc, approval: flow, updatedAt: now };
    await this.deps.repo.save(updated);
    await this.record(
      documentId,
      actor.email,
      'approval_requested',
      flow.steps.map((s) => s.approver).join(', '),
    );
    await this.notifyApprover(updated, currentApprover(flow));
    return updated;
  }

  decideApproval(
    actor: DocumentActor,
    documentId: string,
    decision: ApprovalDecision,
    comment?: string,
  ): Promise<DocumentRecord> {
    return this.serialized(documentId, () =>
      this.decideApprovalLocked(actor, documentId, decision, comment),
    );
  }

  private async decideApprovalLocked(
    actor: DocumentActor,
    documentId: string,
    decision: ApprovalDecision,
    comment?: string,
  ): Promise<DocumentRecord> {
    const doc = await this.requireDocument(documentId);
    if (!doc.approval) throw new NotFoundError('no approval is in progress');
    // Being a listed approver is itself the grant — approvers need not be shared on the doc.
    const now = this.deps.clock.now().toISOString();
    const flow = applyDecision(doc.approval, actor.email, decision, comment, now);
    const updated = { ...doc, approval: flow, updatedAt: now };
    await this.deps.repo.save(updated);
    await this.record(
      documentId,
      actor.email,
      decision === 'approved' ? 'approval_approved' : 'approval_rejected',
      comment?.trim() || undefined,
    );
    if (flow.status === 'pending') {
      await this.notifyApprover(updated, currentApprover(flow));
    } else {
      await this.notify(() =>
        this.deps.notifier.send({
          from: flow.requestedBy,
          to: [flow.requestedBy],
          subject: `${flow.status === 'approved' ? 'Approved' : 'Rejected'}: ${doc.title}`,
          html: `<p><b>${esc(normalizeEmail(actor.email))}</b> ${flow.status === 'approved' ? 'approved' : 'rejected'} “${esc(doc.title)}” (v${flow.version}).${comment?.trim() ? ` Comment: ${esc(comment.trim())}` : ''}</p>`,
        }),
      );
    }
    return updated;
  }

  // ── Signing ────────────────────────────────────────────────────────────────

  createSignatureRequest(
    actor: DocumentActor,
    documentId: string,
    input: {
      signers: Array<{ email: string; name?: string; fields?: SignerFieldSpec[] }>;
      message?: string;
      linkBase: string;
      /** Days until a still-pending envelope lapses (1..365). */
      expiresInDays?: number;
      /** Automatic nudges to the active signer. */
      reminders?: ReminderSettings;
    },
  ): Promise<SignatureRequest> {
    return this.serialized(documentId, () =>
      this.createSignatureRequestLocked(actor, documentId, input),
    );
  }

  private async createSignatureRequestLocked(
    actor: DocumentActor,
    documentId: string,
    input: {
      signers: Array<{ email: string; name?: string; fields?: SignerFieldSpec[] }>;
      message?: string;
      linkBase: string;
      /** Days until a still-pending envelope lapses (1..365). */
      expiresInDays?: number;
      /** Automatic nudges to the active signer. */
      reminders?: ReminderSettings;
    },
  ): Promise<SignatureRequest> {
    const doc = await this.requireDocument(documentId);
    if (!canManage(doc, actor)) {
      throw new PermissionDeniedError('only the owner can send this document for signature');
    }
    const version = currentVersion(doc);
    if (baseContentType(version.contentType) !== 'application/pdf') {
      throw new ValidationError('only PDF documents can be sent for signature');
    }
    // Validate the actual bytes NOW: a mislabeled or corrupt PDF would otherwise sail through and
    // only fail at finalize — after every signer has signed, when there is no clean way out. The
    // magic-byte sniff is cheap triage; assertReadable is the stamper's full parse.
    const sourceBlob = await this.deps.blobs.get(version.blobId);
    if (!sourceBlob || !isPdfBytes(sourceBlob.bytes)) {
      throw new ValidationError('this file is not a valid PDF, so it cannot be sent for signature');
    }
    await this.deps.stamper.assertReadable(sourceBlob.bytes);
    if (doc.approval && doc.approval.status !== 'approved') {
      throw new ConflictError(
        doc.approval.status === 'pending'
          ? 'the approval in progress must finish before signing'
          : 'a rejected document cannot be sent for signature — upload a revised version',
      );
    }
    const open = (await this.deps.requests.listByDocument(documentId)).filter(
      (r) => r.status === 'pending',
    );
    if (open.length > 0)
      throw new ConflictError('a signature request is already out for this document');
    // Must be exactly an http(s) ORIGIN — it is interpolated into outbound email HTML, so a
    // Host-header-derived value with quotes/brackets/paths must never survive to a template.
    const linkBase = input.linkBase.trim().replace(/\/$/, '');
    let parsed: URL;
    try {
      parsed = new URL(linkBase);
    } catch {
      throw new ValidationError('invalid link base');
    }
    if (parsed.origin !== linkBase || !/^https?:$/.test(parsed.protocol)) {
      throw new ValidationError('invalid link base');
    }
    const now = this.deps.clock.now().toISOString();
    const expiresInDays = assertExpiresInDays(input.expiresInDays);
    const request: SignatureRequest = {
      id: this.deps.ids.next('sigreq'),
      documentId,
      version: version.version,
      title: doc.title,
      createdBy: normalizeEmail(actor.email),
      createdAt: now,
      message: input.message?.trim() || undefined,
      linkBase,
      status: 'pending',
      ...(expiresInDays
        ? {
            expiresAt: new Date(
              this.deps.clock.now().getTime() + expiresInDays * 24 * 60 * 60 * 1000,
            ).toISOString(),
          }
        : {}),
      ...(input.reminders ? { reminders: assertReminderSettings(input.reminders) } : {}),
      signers: createSigners(input.signers, () => this.deps.tokens.mint()),
    };
    await this.deps.requests.save(request);
    await this.record(
      documentId,
      actor.email,
      'signature_requested',
      request.signers.map((s) => s.email).join(' → '),
    );
    await this.notifySigner(request, activeSigner(request));
    return request;
  }

  cancelSignatureRequest(
    actor: DocumentActor,
    documentId: string,
    requestId: string,
  ): Promise<SignatureRequest> {
    return this.serialized(documentId, () =>
      this.cancelSignatureRequestLocked(actor, documentId, requestId),
    );
  }

  private async cancelSignatureRequestLocked(
    actor: DocumentActor,
    documentId: string,
    requestId: string,
  ): Promise<SignatureRequest> {
    const doc = await this.requireDocument(documentId);
    if (!canManage(doc, actor))
      throw new PermissionDeniedError('only the owner can cancel this request');
    const request = await this.deps.requests.get(requestId);
    if (!request || request.documentId !== documentId)
      throw new NotFoundError('signature request not found');
    if (request.status !== 'pending')
      throw new ConflictError('this signature request is already settled');
    if (allSigned(request) && !request.finalizeError) {
      // Every signature has been collected — only sealing is outstanding. Cancelling here would
      // discard a fully-executed signing round; the owner should retry sealing instead. Once a
      // seal attempt has FAILED (finalizeError set), cancel becomes the escape hatch so an
      // unsealable envelope can never permanently wedge the document.
      throw new ConflictError('everyone has signed — retry sealing instead of cancelling');
    }
    const now = this.deps.clock.now().toISOString();
    const updated: SignatureRequest = { ...request, status: 'cancelled', cancelledAt: now };
    await this.deps.requests.save(updated);
    await this.record(documentId, actor.email, 'signature_cancelled');
    const pendingSigners = request.signers
      .filter((s) => s.status === 'pending')
      .map((s) => s.email);
    if (pendingSigners.length > 0) {
      await this.notify(() =>
        this.deps.notifier.send({
          from: request.createdBy,
          to: pendingSigners,
          subject: `Cancelled: signature request for ${request.title}`,
          html: `<p>The signature request for “${esc(request.title)}” was cancelled. No action is needed.</p>`,
        }),
      );
    }
    return updated;
  }

  /** Public /sign page load. Records first view. */
  async viewByToken(token: string): Promise<TokenView> {
    const located = await this.deps.requests.getByToken(token);
    if (!located) throw new NotFoundError('this signing link is invalid or was cancelled');
    return this.serialized(located.request.documentId, async () => {
      // Re-resolve inside the lock — a concurrent sign/cancel may have advanced the envelope.
      const found = await this.deps.requests.getByToken(token);
      if (!found) throw new NotFoundError('this signing link is invalid or was cancelled');
      let { request, signer } = found;
      if (!signer.viewedAt && signer.status === 'pending') {
        const now = this.deps.clock.now().toISOString();
        request = {
          ...request,
          signers: request.signers.map((s) => (s.token === token ? { ...s, viewedAt: now } : s)),
        };
        signer = { ...signer, viewedAt: now };
        await this.deps.requests.save(request);
        await this.record(request.documentId, `signer:${signer.email}`, 'signature_viewed');
      }
      return { request, signer, isActive: activeSigner(request)?.token === token };
    });
  }

  /** Bytes the token holder may see: the completed sealed PDF once done, else the source version. */
  async getTokenDocumentBytes(token: string): Promise<StoredBlob> {
    const found = await this.deps.requests.getByToken(token);
    if (!found) throw new NotFoundError('this signing link is invalid or was cancelled');
    const { request } = found;
    // A cancelled/declined envelope's links stop serving the document — the token was granted for
    // a signing that is no longer happening.
    if (request.status === 'cancelled' || request.status === 'declined') {
      throw new NotFoundError('this signing link is invalid or was cancelled');
    }
    const blobId = request.completed?.blobId ?? (await this.sourceBlobId(request));
    const blob = await this.deps.blobs.get(blobId);
    if (!blob) throw new NotFoundError('stored file is missing');
    return blob;
  }

  async signByToken(token: string, data: SignatureData): Promise<SignatureRequest> {
    if (data.signatureImage !== undefined) {
      if (!data.signatureImage.startsWith(SIGNATURE_IMAGE_PREFIX)) {
        throw new ValidationError('the drawn signature must be a PNG image');
      }
      if (data.signatureImage.length > MAX_SIGNATURE_IMAGE_BYTES) {
        throw new ValidationError('the drawn signature is too large');
      }
    }
    const located = await this.deps.requests.getByToken(token);
    if (!located) throw new NotFoundError('this signing link is invalid or was cancelled');
    return this.serialized(located.request.documentId, () => this.signByTokenLocked(token, data));
  }

  private async signByTokenLocked(token: string, data: SignatureData): Promise<SignatureRequest> {
    // Re-resolve inside the lock: a double-submit of the same token must see the first submit's
    // 'signed' state (and error), not race it into a second finalize.
    const found = await this.deps.requests.getByToken(token);
    if (!found) throw new NotFoundError('this signing link is invalid or was cancelled');
    const now = this.deps.clock.now().toISOString();
    let request = applySignature(found.request, token, data, now);
    // Persist the signature BEFORE finalizing so a stamping/sealing failure never loses it.
    await this.deps.requests.save(request);
    try {
      // Best-effort: the signature is already persisted (the request record holds the typed name,
      // time, IP) — an audit-store hiccup here must not block finalize or the next-signer invite.
      await this.record(
        request.documentId,
        `signer:${found.signer.email}`,
        'signed',
        `as "${data.typedName.trim()}"`,
      );
    } catch {
      // recorded state stands; the audit line is the casualty
    }
    if (allSigned(request)) {
      // A finalize failure must not surface as a signing failure: the signature IS recorded. The
      // envelope stays pending with `finalizeError` set and the owner can retry sealing.
      try {
        request = await this.finalize(request);
      } catch (error: unknown) {
        // finalize() commits with requests.save(completed) and everything after that commit is
        // best-effort — but re-check anyway: if the completed record IS persisted, this failure
        // was post-commit and must not be allowed to revert a sealed envelope to pending.
        const persisted = await this.deps.requests.get(request.id);
        if (persisted?.status === 'completed') {
          request = persisted;
        } else {
          const message = error instanceof Error ? error.message : 'sealing failed';
          request = { ...request, finalizeError: message };
          await this.deps.requests.save(request);
          try {
            await this.record(request.documentId, 'platform', 'seal_failed', message);
          } catch {
            // finalizeError is already persisted — an audit outage on top of a seal failure must
            // not turn the signer's (successful) signing into an error.
          }
          await this.notify(() =>
            this.deps.notifier.send({
              from: request.createdBy,
              to: [request.createdBy],
              subject: `Action needed — sealing failed: ${request.title}`,
              html: `<p>Everyone has signed “${esc(request.title)}”, but the platform could not produce the sealed PDF (${esc(message)}). Open the document in Documents and retry sealing.</p>`,
            }),
          );
        }
      }
    } else {
      await this.notifySigner(request, activeSigner(request));
    }
    return request;
  }

  /** Owner retry after a finalize failure (all signatures are already collected). */
  retryFinalize(
    actor: DocumentActor,
    documentId: string,
    requestId: string,
  ): Promise<SignatureRequest> {
    return this.serialized(documentId, async () => {
      const doc = await this.requireDocument(documentId);
      if (!canManage(doc, actor))
        throw new PermissionDeniedError('only the owner can retry sealing');
      const request = await this.deps.requests.get(requestId);
      if (!request || request.documentId !== documentId) {
        throw new NotFoundError('signature request not found');
      }
      if (request.status === 'completed') return request;
      if (request.status !== 'pending' || !allSigned(request)) {
        throw new ConflictError('this signature request is not waiting to be sealed');
      }
      return this.finalize(request);
    });
  }

  async declineByToken(token: string, reason?: string): Promise<SignatureRequest> {
    const located = await this.deps.requests.getByToken(token);
    if (!located) throw new NotFoundError('this signing link is invalid or was cancelled');
    return this.serialized(located.request.documentId, () =>
      this.declineByTokenLocked(token, reason),
    );
  }

  private async declineByTokenLocked(token: string, reason?: string): Promise<SignatureRequest> {
    const found = await this.deps.requests.getByToken(token);
    if (!found) throw new NotFoundError('this signing link is invalid or was cancelled');
    const now = this.deps.clock.now().toISOString();
    const request = applyDecline(found.request, token, reason, now);
    await this.deps.requests.save(request);
    await this.record(
      request.documentId,
      `signer:${found.signer.email}`,
      'sign_declined',
      reason?.trim() || undefined,
    );
    await this.notify(() =>
      this.deps.notifier.send({
        from: request.createdBy,
        to: [request.createdBy],
        subject: `Declined: ${request.title}`,
        html: `<p><b>${esc(found.signer.email)}</b> declined to sign “${esc(request.title)}”.${reason?.trim() ? ` Reason: ${esc(reason.trim())}` : ''}</p>`,
      }),
    );
    return request;
  }

  /** Authed download of the sealed, completed PDF. */
  async getSignedBytes(
    actor: DocumentActor,
    documentId: string,
    requestId: string,
  ): Promise<StoredBlob> {
    const doc = await this.requireDocument(documentId);
    if (!canView(doc, actor)) throw new NotFoundError(`document ${documentId} not found`);
    const request = await this.deps.requests.get(requestId);
    if (!request || request.documentId !== documentId || !request.completed) {
      throw new NotFoundError('signed document not found');
    }
    const blob = await this.deps.blobs.get(request.completed.blobId);
    if (!blob) throw new NotFoundError('stored file is missing');
    return blob;
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  private async requireDocument(id: string): Promise<DocumentRecord> {
    const doc = await this.deps.repo.get(id);
    if (!doc) throw new NotFoundError(`document ${id} not found`);
    return doc;
  }

  /** Upload gate: non-empty, and a file CLAIMING to be a PDF must actually start with %PDF- —
   * a mislabeled file would otherwise pass every check and only fail at finalize, after every
   * signer has signed. */
  private assertUploadable(file: FileInput): void {
    if (file.bytes.byteLength === 0) throw new ValidationError('the uploaded file is empty');
    if (baseContentType(file.contentType) === 'application/pdf' && !isPdfBytes(file.bytes)) {
      throw new ValidationError('this file is labeled as a PDF but its contents are not a PDF');
    }
  }

  private async sourceBlobId(request: SignatureRequest): Promise<string> {
    const doc = await this.requireDocument(request.documentId);
    const v = versionOf(doc, request.version);
    if (!v) throw new NotFoundError(`version ${request.version} not found`);
    return v.blobId;
  }

  private async record(
    documentId: string,
    actor: string,
    action: AuditAction,
    detail?: string,
  ): Promise<void> {
    await this.deps.audit.append({
      id: this.deps.ids.next('aud'),
      documentId,
      at: this.deps.clock.now().toISOString(),
      actor: normalizeEmail(actor),
      action,
      detail,
    });
  }

  /**
   * Notifications are ADVISORY: by the time one is sent the state change is already persisted, so
   * a mail-relay failure must never fail the operation — and, worse, must never propagate into an
   * outer catch that would roll persisted state back. The UI's copy-sign-link affordance is the
   * manual fallback when an invite email is lost.
   */
  private async notify(send: () => Promise<void>): Promise<void> {
    try {
      await send();
    } catch {
      // best-effort by design
    }
  }

  private async notifyApprover(doc: DocumentRecord, approver: string | null): Promise<void> {
    const approval = doc.approval;
    if (!approver || !approval) return;
    await this.notify(() =>
      this.deps.notifier.send({
        from: approval.requestedBy,
        to: [approver],
        subject: `Approval needed: ${doc.title}`,
        html: `<p><b>${esc(approval.requestedBy)}</b> is asking you to review “${esc(doc.title)}” (v${approval.version}).${approval.message ? `</p><p>${esc(approval.message)}` : ''}</p><p>Open the document in Documents to approve or reject.</p>`,
      }),
    );
  }

  /**
   * Background reminder pass (idempotent — call as often as you like): for every pending envelope
   * with reminder settings whose nudge is due, email the active signer their signing link and
   * stamp `lastReminderAt`. Failures on one envelope never block the rest.
   */
  async runReminderPass(): Promise<{ sent: number }> {
    const open = await this.deps.requests.listOpen();
    const nowIso = this.deps.clock.now().toISOString();
    let sent = 0;
    for (const candidate of open) {
      if (!reminderDue(candidate, nowIso)) continue;
      try {
        await this.serialized(candidate.documentId, async () => {
          // Re-read inside the lock — a concurrent sign/cancel must win over a reminder.
          const request = await this.deps.requests.get(candidate.id);
          const at = this.deps.clock.now().toISOString();
          if (!request || !reminderDue(request, at)) return;
          const signer = activeSigner(request);
          if (!signer) return;
          const link = `${request.linkBase}/sign/${signer.token}`;
          await this.deps.notifier.send({
            from: request.createdBy,
            to: [signer.email],
            subject: `Reminder: ${request.title} is waiting for your signature`,
            html: `<p>A reminder from <b>${esc(request.createdBy)}</b> — “${esc(request.title)}” is still waiting for your signature.</p><p><a href="${esc(link)}">Review &amp; sign the document</a></p>`,
          });
          await this.deps.requests.save({ ...request, lastReminderAt: at });
          await this.record(
            request.documentId,
            'platform',
            'reminder_sent',
            `to ${signer.email}`,
          ).catch(() => undefined);
          sent += 1;
        });
      } catch {
        // Best-effort: one bad envelope (or a transient notifier failure) must not stop the pass.
      }
    }
    return { sent };
  }

  private async notifySigner(request: SignatureRequest, signer: Signer | null): Promise<void> {
    if (!signer) return;
    const link = `${request.linkBase}/sign/${signer.token}`;
    await this.notify(() =>
      this.deps.notifier.send({
        from: request.createdBy,
        to: [signer.email],
        subject: `Signature requested: ${request.title}`,
        html: `<p><b>${esc(request.createdBy)}</b> is asking you to sign “${esc(request.title)}”.${request.message ? `</p><p>${esc(request.message)}` : ''}</p><p><a href="${esc(link)}">Review &amp; sign the document</a></p>`,
      }),
    );
  }

  /** All parties have signed: stamp the certificate page, seal, store, notify everyone. */
  private async finalize(request: SignatureRequest): Promise<SignatureRequest> {
    const sourceBlob = await this.deps.blobs.get(await this.sourceBlobId(request));
    if (!sourceBlob) throw new NotFoundError('stored file is missing');
    const doc = await this.requireDocument(request.documentId);
    const source = versionOf(doc, request.version);
    if (!source) throw new NotFoundError(`version ${request.version} not found`);
    const now = this.deps.clock.now().toISOString();
    const stamped = await this.deps.stamper.appendCertificate(sourceBlob.bytes, {
      documentTitle: request.title,
      documentSha256: source.sha256,
      requestId: request.id,
      completedAt: now,
      signers: request.signers.map((s) => ({
        name: s.name ?? s.typedName ?? s.email,
        email: s.email,
        signedAt: s.signedAt ?? now,
        typedName: s.typedName ?? '',
        ip: s.ip,
        signatureImage: s.signatureImage,
        // Responses in spec order — the legally meaningful record of what each party answered.
        responses: (s.fields ?? [])
          .filter((f) => s.fieldValues?.[f.id] !== undefined)
          .map((f) => ({ label: f.label, value: s.fieldValues![f.id]! })),
      })),
    });
    const stored = await this.deps.blobs.put(stamped, {
      contentType: 'application/pdf',
      filename: `${request.title.replace(/[^\w.-]+/g, '_')}-signed.pdf`,
    });
    const seal = await this.deps.sealer.seal(stored.sha256);
    const completed: SignatureRequest = {
      ...request,
      status: 'completed',
      finalizeError: undefined,
      completed: { blobId: stored.id, sha256: stored.sha256, sealedAt: now, seal },
    };
    // COMMIT POINT — the save below makes the envelope completed. Everything after it is
    // best-effort: an audit/email failure past this line must never propagate to a caller whose
    // catch would revert the persisted completed record to pending.
    await this.deps.requests.save(completed);
    try {
      await this.record(
        request.documentId,
        'platform',
        'completed_sealed',
        `sha256 ${stored.sha256.slice(0, 16)}…`,
      );
    } catch {
      // the envelope record itself carries the seal — a lost audit line must not undo completion
    }
    // Everyone gets a download link: signers via their own token, the creator via the app.
    for (const s of completed.signers) {
      await this.notify(() =>
        this.deps.notifier.send({
          from: request.createdBy,
          to: [s.email],
          subject: `Completed: ${request.title}`,
          html: `<p>Everyone has signed “${esc(request.title)}”. <a href="${esc(`${request.linkBase}/sign/${s.token}`)}">Download the signed document</a>.</p>`,
        }),
      );
    }
    await this.notify(() =>
      this.deps.notifier.send({
        from: request.createdBy,
        to: [request.createdBy],
        subject: `Completed: ${request.title}`,
        html: `<p>Everyone has signed “${esc(request.title)}”. The sealed document is available on the document page in Documents.</p>`,
      }),
    );
    return completed;
  }
}
