'use server';

import { revalidatePath } from 'next/cache';
import { sanitizeEmailHtml } from '@email-platform/ui';
import { metrics } from '@email-platform/observability';
import type { AttachmentMeta } from '@email-platform/mailbox';
import { platform } from './platform';
import { getActor } from './session';
import { displayName } from './ui-helpers';
import type { ActionResult } from './action-types';

function requireAuth(): boolean {
  return getActor() !== null;
}

// Total send cap (25 MB) compared against base64-encoded size (~1.33×), matching MTA policy.
const SEND_LIMIT_BYTES = 25 * 1024 * 1024;
const MAX_ATTACHMENTS_COUNT = 50;
const encodedSize = (rawBytes: number): number => Math.ceil(rawBytes / 3) * 4;

/**
 * Persist uploaded files AND any selected shared company documents into the attachment blob store,
 * returning their metadata. Enforces the file-count and total (base64-encoded) size caps across both
 * sources. Uploaded files come as `attachments` File entries; company documents come as a comma-
 * joined `orgDocIds` list — each is fetched from the identity store (bytes + meta) and copied into
 * the attachment blob store. Empty entries (e.g. an untouched file input) are skipped; a missing
 * filename falls back so it never enters the domain blank. Throws a plain Error the caller surfaces.
 */
async function persistAttachments(formData: FormData): Promise<AttachmentMeta[]> {
  const files = formData
    .getAll('attachments')
    .filter((f): f is File => f instanceof File && f.size > 0);
  const orgDocIds = String(formData.get('orgDocIds') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (files.length + orgDocIds.length > MAX_ATTACHMENTS_COUNT) {
    throw new Error(`Too many attachments (max ${MAX_ATTACHMENTS_COUNT}).`);
  }
  let total = 0;
  const metas: AttachmentMeta[] = [];
  try {
    for (const file of files) {
      total += encodedSize(file.size);
      if (total > SEND_LIMIT_BYTES) throw new Error('Attachments exceed the 25 MB limit.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const contentType = file.type || 'application/octet-stream';
      const filename = file.name.trim() || 'attachment';
      const { id, size, sha256 } = await platform.blobs.put(bytes, { contentType, filename });
      metas.push({
        id,
        blobId: id,
        filename,
        contentType,
        size,
        sha256,
        inline: contentType.startsWith('image/'),
      });
    }
    // Company documents are scoped to the SENDER'S organisation (resolved via their mail domain):
    // the posted ids are user input, and an unscoped fetch would let one organisation's users
    // attach another organisation's documents. Fail closed — no resolvable org, no company docs.
    const senderEmail = getActor()?.email ?? '';
    const senderOrg =
      orgDocIds.length > 0
        ? await platform.identity.service
            .organizationForDomain(senderEmail.split('@')[1] ?? '')
            .catch(() => null)
        : null;
    for (const docId of orgDocIds) {
      const doc = senderOrg
        ? await platform.identity.service.getOrgDocument(docId, senderOrg.id)
        : null;
      if (!doc) continue; // removed since the composer loaded it, or not this org's — skip quietly
      total += encodedSize(doc.bytes.length);
      if (total > SEND_LIMIT_BYTES) throw new Error('Attachments exceed the 25 MB limit.');
      const contentType = doc.meta.contentType || 'application/octet-stream';
      const filename = doc.meta.filename.trim() || 'attachment';
      const { id, size, sha256 } = await platform.blobs.put(doc.bytes, { contentType, filename });
      metas.push({
        id,
        blobId: id,
        filename,
        contentType,
        size,
        sha256,
        inline: contentType.startsWith('image/'),
      });
    }
  } catch (e) {
    await discardBlobs(metas); // no orphaned bytes if a later file trips the cap
    throw e;
  }
  return metas;
}

/** Best-effort cleanup of blobs whose message never got saved (avoids orphaned bytes). */
async function discardBlobs(metas: AttachmentMeta[]): Promise<void> {
  await Promise.all(metas.map((m) => platform.blobs.delete(m.blobId).catch(() => {})));
}

export async function sendMail(_prev: ReplyResult, formData: FormData): Promise<ReplyResult> {
  if (!requireAuth()) return { ok: false, message: 'Not authenticated' };
  const parseList = (key: string): string[] =>
    String(formData.get(key) ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  const to = parseList('to');
  const cc = parseList('cc');
  const bcc = parseList('bcc');
  const subject = String(formData.get('subject') ?? '');
  // The compose body is rich HTML from the editor — sanitize before it is stored/rendered.
  const body = sanitizeEmailHtml(String(formData.get('body') ?? ''));
  if (to.length === 0) return { ok: false, message: 'Add at least one recipient.' };

  let attachments: AttachmentMeta[] = [];
  try {
    attachments = await persistAttachments(formData);
    const sent = await platform.mailbox.sendComposed({
      to,
      cc,
      bcc,
      subject,
      body,
      ...(attachments.length ? { attachments } : {}),
    });
    revalidatePath('/mail', 'layout');
    metrics.counter('outbound_sent_total').inc();
    return { ok: true, message: 'Message sent', sentId: sent.id };
  } catch (e) {
    await discardBlobs(attachments); // the message was never filed — don't leak its bytes
    metrics.counter('outbound_failed_total').inc();
    return { ok: false, message: e instanceof Error ? e.message : 'Could not send' };
  }
}

export interface ReplyResult extends ActionResult {
  /** Id of the just-sent message, so the client can offer an undo. */
  sentId?: string;
}

/**
 * Reply to (or forward from) a message via the inline composer. Sends and files the copy into the
 * same conversation, then returns the sent id so the UI can show a "Message sent · Undo" toast.
 */
export async function submitReply(_prev: ReplyResult, formData: FormData): Promise<ReplyResult> {
  if (!requireAuth()) return { ok: false, message: 'Not authenticated' };
  const parseList = (key: string): string[] =>
    String(formData.get(key) ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  const messageId = String(formData.get('messageId') ?? '');
  const subject = String(formData.get('subject') ?? '');
  // Reply body is rich HTML from the editor — sanitize before it is stored/rendered.
  const body = sanitizeEmailHtml(String(formData.get('body') ?? ''));
  const to = parseList('to');
  const cc = parseList('cc');
  const bcc = parseList('bcc');

  if (!messageId) return { ok: false, message: 'Nothing to reply to.' };
  if (to.length === 0) return { ok: false, message: 'Add at least one recipient.' };
  if (body.replace(/<[^>]*>/g, '').trim() === '')
    return { ok: false, message: 'Write a message first.' };

  let attachments: AttachmentMeta[] = [];
  try {
    attachments = await persistAttachments(formData);
    const sent = await platform.mailbox.reply(messageId, {
      to,
      cc,
      bcc,
      subject,
      body,
      ...(attachments.length ? { attachments } : {}),
    });
    revalidatePath('/mail', 'layout');
    return { ok: true, message: 'Message sent', sentId: sent.id };
  } catch (e) {
    await discardBlobs(attachments);
    return { ok: false, message: e instanceof Error ? e.message : 'Could not send message' };
  }
}

/** Undo a just-sent message by recalling it (deleteMessage enforces owner + undo-window). */
export async function undoReply(sentId: string): Promise<void> {
  if (!requireAuth()) return;
  try {
    await platform.mailbox.deleteMessage(sentId);
  } catch {
    /* no longer recallable (window elapsed / not owner) — leave it sent */
  }
  revalidatePath('/mail', 'layout');
}

export interface RecipientSuggestion {
  name: string;
  email: string;
  source: 'recent' | 'personal' | 'gal';
}

/**
 * Recipient autocomplete for the composer (Doc-1 SYS-CON-003): ranked over personal contacts, the
 * global address list, and recently-used recipients.
 */
export async function suggestRecipients(rawQuery: string): Promise<RecipientSuggestion[]> {
  if (!requireAuth()) return [];
  const query = rawQuery.trim();
  const all = await platform.repo.messages();
  const recent = [...new Set(all.filter((m) => m.folder === 'Sent').flatMap((m) => m.to))].slice(
    0,
    20,
  );
  const suggestions = await platform.contacts.autocomplete(platform.owner, query, recent);
  // Enrich display names from the address book so recent-only addresses still show a real name.
  const dir = await platform.directory.list();
  const nameByEmail = new Map(
    dir.map((e) => [e.email.toLowerCase(), `${e.firstName} ${e.lastName}`.trim()]),
  );
  return suggestions.map((s) => {
    const fromDir = nameByEmail.get(s.email.toLowerCase());
    const name = fromDir || (s.name.includes('@') ? displayName(s.email) : s.name);
    return { name, email: s.email, source: s.source };
  });
}

export interface ContactSuggestion {
  name: string;
  email: string;
}

export interface ThreadSuggestion {
  threadId: string;
  subject: string;
  /** Distinct participant addresses in the thread (for the secondary line). */
  participants: string[];
}

export interface SearchSuggestions {
  contacts: ContactSuggestion[];
  threads: ThreadSuggestion[];
}

const MAX_CONTACTS = 5;
const MAX_THREADS = 8;

/**
 * Type-ahead suggestions for the search palette (Doc-1 SYS-MBX-005): people whose address matches the
 * query, and conversations that match it. Powers the "Contacts / Threads" sections shown as you type.
 */
export async function searchSuggest(rawQuery: string): Promise<SearchSuggestions> {
  if (!requireAuth()) return { contacts: [], threads: [] };
  const query = rawQuery.trim();
  if (query.length === 0) return { contacts: [], threads: [] };
  const lower = query.toLowerCase();

  const all = await platform.repo.messages();

  // Contacts: unique participant addresses containing the query (most-recent first).
  const byRecency = [...all].sort(
    (a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime(),
  );
  const seen = new Set<string>();
  const contacts: ContactSuggestion[] = [];
  for (const m of byRecency) {
    for (const addr of [m.from, ...m.to]) {
      const key = addr.toLowerCase();
      if (key.includes(lower) && !seen.has(key)) {
        seen.add(key);
        contacts.push({ name: displayName(addr), email: addr });
        if (contacts.length >= MAX_CONTACTS) break;
      }
    }
    if (contacts.length >= MAX_CONTACTS) break;
  }

  // Threads: matching messages grouped by conversation, newest first, with participants.
  const results = await platform.mailbox.search(query);
  const latestByThread = new Map<string, (typeof results)[number]>();
  for (const m of results) {
    const prev = latestByThread.get(m.threadId);
    if (!prev || new Date(m.receivedAt).getTime() > new Date(prev.receivedAt).getTime()) {
      latestByThread.set(m.threadId, m);
    }
  }
  const threads: ThreadSuggestion[] = [...latestByThread.values()]
    .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime())
    .slice(0, MAX_THREADS)
    .map((m) => {
      const participants = new Set<string>();
      for (const other of all) {
        if (other.threadId !== m.threadId) continue;
        participants.add(other.from);
        for (const t of other.to) participants.add(t);
      }
      return {
        threadId: m.threadId,
        subject: m.subject || '(no subject)',
        participants: [...participants].slice(0, 4),
      };
    });

  return { contacts, threads };
}

export async function starMessage(id: string, starred: boolean): Promise<void> {
  if (!requireAuth()) return;
  await platform.mailbox.star(id, starred);
  revalidatePath('/mail', 'layout');
}

export async function archiveMessage(id: string): Promise<void> {
  if (!requireAuth()) return;
  await platform.mailbox.archive(id);
  revalidatePath('/mail', 'layout');
}

export async function trashMessage(id: string): Promise<void> {
  if (!requireAuth()) return;
  await platform.mailbox.trash(id);
  revalidatePath('/mail', 'layout');
}

export async function markThreadRead(id: string, read: boolean): Promise<void> {
  if (!requireAuth()) return;
  await platform.mailbox.markRead(id, read);
  revalidatePath('/mail', 'layout');
}

/** Thread-level quick actions for the conversation list (operate on every message in the thread). */
export async function starThread(threadId: string, starred: boolean): Promise<void> {
  if (!requireAuth()) return;
  try {
    const thread = await platform.mailbox.getThread(threadId);
    await platform.mailbox.starMany(
      thread.messages.map((m) => m.id),
      starred,
    );
  } catch {
    /* thread vanished — nothing to do */
  }
  revalidatePath('/mail', 'layout');
}

export async function archiveThread(threadId: string): Promise<void> {
  if (!requireAuth()) return;
  try {
    const thread = await platform.mailbox.getThread(threadId);
    for (const m of thread.messages) await platform.mailbox.archive(m.id);
  } catch {
    /* ignore */
  }
  revalidatePath('/mail', 'layout');
}

export async function trashThread(threadId: string): Promise<void> {
  if (!requireAuth()) return;
  try {
    const thread = await platform.mailbox.getThread(threadId);
    for (const m of thread.messages) await platform.mailbox.trash(m.id);
  } catch {
    /* ignore */
  }
  revalidatePath('/mail', 'layout');
}

export async function markThreadReadByThread(threadId: string, read: boolean): Promise<void> {
  if (!requireAuth()) return;
  try {
    const thread = await platform.mailbox.getThread(threadId);
    await platform.mailbox.markManyRead(
      thread.messages.map((m) => m.id),
      read,
    );
  } catch {
    /* ignore */
  }
  revalidatePath('/mail', 'layout');
}

/** Snooze a whole thread until `untilIso` (moves it out of the inbox until then — SYS-MBX). */
export async function snoozeThread(threadId: string, untilIso: string): Promise<void> {
  if (!requireAuth()) return;
  const until = new Date(untilIso);
  if (Number.isNaN(until.getTime())) return;
  try {
    const thread = await platform.mailbox.getThread(threadId);
    for (const m of thread.messages) await platform.mailbox.snooze(m.id, until);
  } catch {
    /* ignore */
  }
  revalidatePath('/mail', 'layout');
}

const LABEL_COLORS = ['#e5484d', '#d9730d', '#dfab01', '#448361', '#337ea9', '#9065b0', '#c14c8a'];

/** Create-or-apply a label to every message in a thread (UI-LABEL-004). Returns a result message. */
export async function labelThread(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!requireAuth()) return { ok: false, message: 'Not authenticated' };
  const threadId = String(formData.get('threadId') ?? '');
  const name = String(formData.get('label') ?? '').trim();
  if (!threadId || !name) return { ok: false, message: 'Enter a label name.' };
  try {
    const existing = await platform.repo.labels();
    const found = existing.find((l) => l.name.toLowerCase() === name.toLowerCase());
    const color = LABEL_COLORS[existing.length % LABEL_COLORS.length]!;
    const label = found ?? (await platform.mailbox.createLabel(name, color));
    const thread = await platform.mailbox.getThread(threadId);
    for (const m of thread.messages) await platform.mailbox.addLabel(m.id, label.id);
    revalidatePath('/mail', 'layout');
    return { ok: true, message: `Labeled “${name}”.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not apply label.' };
  }
}

export async function updateSettings(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  if (!requireAuth()) return { ok: false, message: 'Not authenticated' };
  const current = await platform.repo.getSettings();
  await platform.repo.saveSettings({
    ...current,
    // Signatures are managed via the Signatures card (SignatureManager) — this form no longer
    // submits a `signature` field. We intentionally preserve `current.signatureHtml` (spread above)
    // as a back-compat fallback that `resolveSignature` uses when no managed signatures exist, so a
    // user who only ever set the legacy single signature keeps it. Do NOT overwrite/wipe it here.
    theme: String(formData.get('theme') ?? 'system') as 'system' | 'light' | 'dark',
    keyboardShortcuts: formData.get('shortcuts') === 'on',
    vacation: {
      ...current.vacation,
      enabled: formData.get('vacationEnabled') === 'on',
      subject: String(formData.get('vacationSubject') ?? ''),
      message: String(formData.get('vacationMessage') ?? ''),
    },
  });
  revalidatePath('/mail/settings');
  return { ok: true, message: 'Settings saved.' };
}

// ---- Signatures (SYS-MBX-007) ----
// The signature `html` is rich text from the editor, so it is sanitized before it is persisted (it
// is later rendered inside outgoing messages). Recipient associations are a plain comma list.

const parseAddresses = (raw: FormDataEntryValue | null): string[] =>
  String(raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/** Create a managed signature from the Signatures card. */
export async function createSignature(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  if (!requireAuth()) return { ok: false, message: 'Not authenticated' };
  const name = String(formData.get('name') ?? '').trim();
  if (!name) return { ok: false, message: 'Name your signature.' };
  try {
    await platform.mailbox.createSignature({
      name,
      html: sanitizeEmailHtml(String(formData.get('html') ?? '')),
      fromAddresses: parseAddresses(formData.get('fromAddresses')),
      makeDefault: formData.get('makeDefault') === 'on',
    });
    revalidatePath('/mail/settings');
    return { ok: true, message: `Signature “${name}” created.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not create signature.' };
  }
}

/** Update an existing signature (name / html / associated from-addresses). */
export async function updateSignature(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  if (!requireAuth()) return { ok: false, message: 'Not authenticated' };
  const id = String(formData.get('id') ?? '');
  const name = String(formData.get('name') ?? '').trim();
  if (!id) return { ok: false, message: 'Missing signature.' };
  if (!name) return { ok: false, message: 'Name your signature.' };
  try {
    await platform.mailbox.updateSignature(id, {
      name,
      html: sanitizeEmailHtml(String(formData.get('html') ?? '')),
      fromAddresses: parseAddresses(formData.get('fromAddresses')),
    });
    revalidatePath('/mail/settings');
    return { ok: true, message: 'Signature updated.' };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not update signature.' };
  }
}

/** Delete a signature by id. */
export async function deleteSignature(id: string): Promise<ActionResult> {
  if (!requireAuth()) return { ok: false, message: 'Not authenticated' };
  try {
    await platform.mailbox.deleteSignature(id);
    revalidatePath('/mail/settings');
    return { ok: true, message: 'Signature deleted.' };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not delete signature.' };
  }
}

/** Set (or clear, with null) the account default signature. */
export async function setDefaultSignature(id: string | null): Promise<ActionResult> {
  if (!requireAuth()) return { ok: false, message: 'Not authenticated' };
  try {
    await platform.mailbox.setDefaultSignature(id);
    revalidatePath('/mail/settings');
    return { ok: true, message: 'Default signature updated.' };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not set default.' };
  }
}
