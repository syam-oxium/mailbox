# mailbox — Deep Dive

> Mailbox core: folders/labels, conversation threading, compose/reply/send (incl. inline-image cid embedding), scheduled + undo send, search, rules, signatures, vacation responder, quota model, attachment blobs. Implements **CAP-MBX** (§4.14), acceptance criteria **SYS-MBX-001…009**, plus **SYS-NFR-003** (attachment caps) and **SYS-NFR-004** (pooled quota). Package: `@email-platform/mailbox`, at `services/mailbox/`.

This is the largest of the four core-mail services (~1.8k lines of src, ~1.5k of tests) and the **only one of the four that is wired into the running product** — webmail composes `MailboxService` per user (see §6).

---

## 1. Source map

All paths relative to `/Users/syamraju/Projects/Mailbox/email-platform/services/mailbox/`.

### `src/domain/message.ts` (136 lines) — messages & threading

| Lines | Item | Account |
| --- | --- | --- |
| 7–16 | `AttachmentMeta` | Metadata-only attachment record riding on messages (SYS-MBX-003). Bytes live behind the `AttachmentBlobStore` port; `contentType` is the *original declared* MIME — the serving route decides what is safe to render, never the domain (comment at 1–6). `contentId?` (15) carries the `cid:` for inline images. |
| 19–37 | `StoredMessage` | The persisted message + flags (SYS-MBX-001/004): `id`, `threadId`, `folder`, `from`, `to[]`, `subject`, `snippet`, `body`, `receivedAt` (ISO), `read`, `starred`, `labelIds[]`, `snoozedUntil?`, threading headers `messageIdHeader` + `references[]`, `attachments?`. |
| 39–41 | `hasAttachments` | `(msg.attachments?.length ?? 0) > 0`. |
| 44–49 | `normalizeSubject` | Strips one-or-more leading `Re:`/`Fwd:`/`Fw:` prefixes (regex `^(\s*(re|fwd|fw)\s*:\s*)+`, case-insensitive), trims, lowercases. Used for the subject-fallback in threading. |
| 56–64 | `correspondents` (private) | The set of participants (sender + recipients) *excluding the mailbox owner*, lowercased. The owner is on every message so it can never distinguish threads (comment 51–55). |
| 66–69 | `overlaps` (private) | Set-intersection test. |
| 80–104 | `resolveThreadId` | The threading algorithm (SYS-MBX-004), three steps in priority order: **(1)** 91–94: walk `msg.references`; if any matches an existing message's `messageIdHeader`, adopt that message's `threadId` (authoritative). **(2)** 95–102: fall back to normalized-subject match, **scoped to correspondent overlap** — the existing message must share at least one non-owner participant. This scope is the fix for the "shows under the wrong thread" bug where two unrelated "Meeting" mails from different senders collapsed into one thread (comment 71–78). **(3)** 103: else start a new thread rooted at `msg.messageIdHeader`. |
| 106–113 | `Thread` | View aggregate: `threadId`, `subject` (first message's), sorted `messages[]`, `lastActivityAt`, `unread` (any unread), `hasAttachment` (any). |
| 115–136 | `groupIntoThreads` | Buckets by `threadId` (116–121), sorts each bucket by `receivedAt` ascending (124), derives the aggregate fields (126–133), then sorts threads by `lastActivityAt` descending (135). |

### `src/domain/compose.ts` (86 lines) — drafts, outbox, scheduled/undo send, templates

| Lines | Item | Account |
| --- | --- | --- |
| 5–14 | `Draft` | `id`, `to/cc/bcc[]`, `subject`, `body`, `updatedAt`, `attachments?`. |
| 16–20 | `ConfidentialOptions` | `expiresAt?`, `noForward`, `requirePasscode` (SYS-MBX-002 confidential mode — carried but never enforced anywhere, see §8). |
| 22 | `OutboxState` | `'undo_hold' \| 'scheduled' \| 'released' \| 'canceled'`. |
| 24–39 | `OutboxEntry` | Queued send. **Carries `cc?` (28–29) and `bcc?` (30–31)** — added so a held/scheduled release delivers them (the historical cc/bcc-drop bug is FIXED; see §8.1). `bcc` is documented envelope-only. Also `subject`, `body`, `state`, `dueAt`, `confidential?`, `attachments?`. |
| 41 | `DEFAULT_UNDO_WINDOW_SECONDS = 15` | The pre-transmission hold window. Note this is a *different* 15 s window from the 10 min post-transmission recall guard in the service (§8.2). |
| 44–67 | `queueForSend` | Pure factory: `dueAt = scheduledAt ?? now + undoWindow` (53); `state = scheduled` iff `scheduledAt` given, else `undo_hold` (62); copies `to`, conditionally spreads `cc`/`bcc` (58–59), `confidential` (64), `attachments` (65). |
| 69–74 | `canUndo` | True while state is `undo_hold`/`scheduled` **and** `dueAt` is still in the future. |
| 76–81 | `dueForRelease` | Filters entries in `undo_hold`/`scheduled` whose `dueAt <= now`. |
| 84–86 | `renderTemplate` | `{{placeholder}}` substitution from a values map; unknown keys become `''`. Pure, tested — but no production caller (§8.9). |

### `src/domain/folders.ts` (44 lines) — system folders & labels

| Lines | Item | Account |
| --- | --- | --- |
| 4–13 | `SYSTEM_FOLDERS` | Fixed tuple: `Inbox, Starred, Snoozed, Sent, Drafts, Spam, Trash, Archive` (SYS-MBX-001). |
| 17–23 | `Label` | `id`, `name`, `color`, `parentId: string \| null` (nesting). |
| 25–27 | `isSystemFolder` | Type-guard membership test; used by the webmail folder route to 404 unknown folders (`apps/webmail/app/mail/[folder]/page.tsx:61`). |
| 30–44 | `validateLabelTree` | For every label, walks the parent chain; returns `false` on a missing parent (39) or a cycle (36, via a `seen` set). Called by `MailboxService.createLabel` before saving. |

### `src/domain/rules.ts` (73 lines) — filters/rules engine

| Lines | Item | Account |
| --- | --- | --- |
| 4–11 | `ConditionField`/`ConditionOp`/`RuleCondition` | Fields `from/to/subject/body`; ops `contains/equals` (SYS-MBX-006). |
| 13–20 | `RuleActions` | `addLabelIds?`, `moveToFolder?`, `markRead?`, `star?`, `forwardTo?`, `skipInbox?`. |
| 22–28 | `Rule` | `id`, `conditions[]` (**AND** semantics, comment 24), `actions`, `enabled`. |
| 30–41 | `fieldValue` (private) | Extracts the matched field; `to` joins with spaces. |
| 43–47 | `conditionMatches` (private) | Case-insensitive; `equals` = exact, `contains` = substring. |
| 49–55 | `RuleEffect` | Accumulated result: `labelIds[]`, `folder?`, `markRead`, `star`, `forwards[]`. |
| 58–73 | `applyRules` | Iterates enabled rules in order; every condition must match (62). `moveToFolder` wins over `skipInbox`; `skipInbox` alone maps to `Archive` (66). Labels are de-duplicated at 71. Later rules override `folder`, OR-in the booleans, append forwards. |

### `src/domain/search.ts` (71 lines) — query parsing & matching

| Lines | Item | Account |
| --- | --- | --- |
| 5–13 | `ParsedQuery` | `text[]` free terms + `from/to/subject/label`, `is:` (`unread/read/starred`), `hasAttachment` (SYS-MBX-005). |
| 15–48 | `parseQuery` | Whitespace-tokenizes; `key:value` tokens (regex `^(\w+):(.+)$`, 18) route to operators; unknown keys and non-operator tokens fall into lowercased free text (44). `is:` only accepts the three known values (38); `has:` only `attachment` (41). |
| 50–71 | `matchesQuery` | AND-combines: substring match on from/to/subject (55–57); read/star flags (58–60); attachment flag comes from the caller via `opts.hasAttachment` (61); `label:` matches label *names* resolved through `opts.labelName` with id fallback (62–65); free text must all appear in `subject + snippet + body` haystack (66–69). |

### `src/domain/settings.ts` (100 lines) — personalization

| Lines | Item | Account |
| --- | --- | --- |
| 3–9 | `VacationResponder` | `enabled`, `subject`, `message`, optional `start`/`end` ISO bounds (SYS-MBX-007). |
| 11–15 | `AutoForward` | `enabled`, `to?`, `keepCopy`. **Never consulted by any code path** (§8.7). |
| 22–27 | `Signature` | Named, reusable signature; `fromAddresses[]` scopes it to sending identities (empty = only usable as account default; comment 17–21). |
| 29–39 | `MailboxSettings` | `signatureHtml` (legacy single signature, back-compat), `signatures[]`, `defaultSignatureId`, `vacation`, `autoForward`, `theme`, `locale`, `keyboardShortcuts`. |
| 41–50 | `DEFAULT_SETTINGS` | All-off defaults; `theme: 'system'`, `locale: 'en-US'`, shortcuts on. |
| 53–59 | `vacationActive` | Enabled + now within `[start, end]` when those bounds exist. |
| 71–100 | `resolveSignature` | Pure precedence resolver: **(1)** address-scoped signature whose `fromAddresses` contains the (case-folded) from address (77–83); **(2)** the `defaultSignatureId` if it still exists (85–88); **(3)** legacy fallback — if there are *no* managed signatures but `signatureHtml` is non-empty, synthesize `{id:'legacy'}` (90–97); else `null`. No clock/ids/I-O (comment 69). Consumed by the webmail *UI* (reply prefill), not by the service send path — see §6 and §8.3. |

### `src/domain/quota.ts` (57 lines) — pooled storage quota

| Lines | Item | Account |
| --- | --- | --- |
| 6–13 | `StorageTier` / `POOLED_GB_PER_SEAT` | `starter: 30`, `business: 50`, `enterprise: 100` GB per licensed seat (SYS-NFR-004). |
| 15–28 | `PoolUsage` / `QuotaStatus` | Usage input; status output with `level: ok/warning/critical/over` and `daysToFull`. |
| 30–32 | Constants | `GB`, `WARN_AT = 0.8`, `CRITICAL_AT = 0.95`. |
| 34–36 | `poolCapacityBytes` | `GB/seat × seats × GB`. |
| 38–52 | `evaluatePool` | Threshold ladder ≥1 → `over`, ≥0.95 → `critical`, ≥0.8 → `warning`; zero capacity counts as fraction 1 (40). `daysToFull = remaining / dailyGrowthBytes`, `Infinity` when not growing (50). |
| 55–57 | `canStore` | `used + incoming <= capacity`. **Pure model only — never called by `receive()` or any production code** (§8.8). |

### `src/domain/inline-images.ts` (79 lines) — inline `<img>` detection + cid rewrite

| Lines | Item | Account |
| --- | --- | --- |
| 13–24 | `InlineImageRef` | `match`, `src`, `kind: 'blob' \| 'data'`, `blobId?`, `dataUrl?`. Rationale (1–10): editor images point at the auth-gated `/api/images/<id>` URL which Zoho/Gmail cannot fetch, so outbound MIME must embed them as `cid:` parts. Pure module — byte I/O lives in the application layer (SYS-ARCH-003). |
| 27 | `IMG_SRC` | `<img … src="…">` regex tolerant of attribute order and either quote style. |
| 30 | `BLOB_URL` | `/api/images/<id>` with optional absolute `scheme://host` prefix. |
| 33 | `DATA_URL` | Only `data:image/(png\|jpe?g\|gif\|webp);base64,…` — SVG and non-image data URIs are deliberately excluded. |
| 41–58 | `findInlineImageRefs` | Scans all `<img>` tags; classifies each src as blob (47–50) or data (52–54); `cid:`, external `http(s)` and every other scheme are ignored (55) so already-embedded and remote images pass through untouched. |
| 66–79 | `rewriteInlineImageSrc` | Rewrites only the `<img>` whose src equals `originalSrc` to `cid:<contentId>`, preserving the original quote character (75–77). `contentId` must not include angle brackets (comment 63). |

### `src/application/mailbox-service.ts` (653 lines) — the use-case orchestrator

| Lines | Item | Account |
| --- | --- | --- |
| 32–47 | `InboundDelivery` | The receive DTO: envelope + `messageIdHeader`, `references?`, `receivedAt?`, raw-byte `attachments?` (with `inline?`/`contentId?`). |
| 49–56 | `MailboxDeps` | `repo`, `clock`, `ids`, `outbound`, `blobs`, `owner` (owner email — a `MailboxService` instance is single-user). |
| 59 | `UNDO_WINDOW_MS = 10 * 60 * 1000` | Post-send **recall** window for `deleteMessage` (10 min) — distinct from the 15 s pre-send hold (§8.2). |
| 62 | `MAX_ATTACHMENTS_TOTAL_BYTES = 25 MiB` | Fail-safe cap matching MTA `SEND_LIMIT_BYTES` / SYS-NFR-003. |
| 65 | `INLINE_CID_DOMAIN = 'mailbox.local'` | Host suffix for generated Content-IDs. |
| 68–78 | `parseImageDataUrl` | Decodes `data:image/*;base64,…` to `{contentType, bytes}`; whitespace-stripped payload; `null` on malformed/empty. |
| 81–99 | `hydrateAttachments` | Metadata → transport bytes: `blobs.get(a.blobId)` per meta; missing blob throws `NotFoundError('Attachment content missing')` (89). |
| 105–193 | `receive` | See §3. Threads (109–119), stores attachment bytes (121–137), tag-strips the snippet *before* slicing 140 chars so HTML never truncates mid-tag (146–152), applies rules (163–171), saves, executes rule forwards via outbound (174–181), sends vacation auto-reply when active (183–191). |
| 195–202 | `listFolder` | `Starred` is a *virtual* folder: starred messages from any folder except Trash (198–200); otherwise exact folder match. Groups into threads. |
| 204–209 | `getThread` | Groups the threadId's messages; `NotFoundError` if empty. |
| 211–220 | `mutate` (private) | Load-by-id → apply pure fn → save (immutable copy pattern). |
| 222–257 | Flag/move ops | `markRead` (222), `star` (225), `move` (228), `archive` = move to Archive (231), `trash` = move to Trash (234), `snooze` sets `snoozedUntil` + folder `Snoozed` (252), `addLabel` set-unions (255). |
| 242–251 | `deleteMessage` | The undo-send **recall** (permanent delete), IDOR-guarded: only the owner's own message, in `Sent`, within `UNDO_WINDOW_MS` of `receivedAt` (245–248). Missing id = idempotent no-op (244); anything else `PermissionDeniedError` (249). |
| 259–264 | `bulk` | Sequentially applies an op over ids. |
| 267–280 | `saveDraft` | Fills defaults, mints id (`draft` prefix), stamps `updatedAt`. |
| 287–346 | `sendComposed` | See §3. Validates recipients + attachment cap, hydrates file attachments, `buildOutboundBody` embeds inline images, mints `messageIdHeader = <id>@local` and sets `threadId = messageIdHeader` (306–307 — a fresh compose deliberately never subject-matches into an existing thread), transmits with the Message-ID stamped on the wire (317), stores the Sent copy with the *original* (non-rewritten) body (327–345). |
| 349–354 | `assertAttachmentSize` (private) | Sum of metas' sizes vs 25 MiB → `ValidationError`. |
| 366–407 | `buildOutboundBody` (private) | For each `findInlineImageRefs` hit: blob refs hydrate from the store (381–386; missing blob → leave src untouched, embed nothing, 383), data URIs decode in place (387–392); running total enforced against the 25 MiB cap (395–398); mints `img-…@mailbox.local` contentId (401), collects an `inline: true` OutboundAttachment and rewrites that one src to `cid:` (402–403). Returns rewritten body + inline attachments. The stored Sent copy keeps the ORIGINAL body (comment 356–365). |
| 415–481 | `reply` | See §3. Same validation/hydration/inline-embedding as `sendComposed`, but: `references = [...original.references, original.messageIdHeader]` (440), wire envelope carries `messageId` + `inReplyTo` + `references` (450–453), and the Sent copy is filed into `original.threadId` (464) so it appears inline in the conversation immediately. |
| 483–505 | `send` | Draft → outbox: looks up the draft (491), delegates to `queueForSend` with optional `scheduledAt` / `undoWindowSeconds` / `confidential`, saves the `OutboxEntry`. Does **not** transmit. |
| 507–512 | `undoSend` | Finds entry; if `canUndo` now, saves `state: 'canceled'` and returns `true`; else `false`. |
| 515–556 | `processOutbox` | Releases due entries: hydrates attachments (519), computes `messageIdHeader = <entry.id>@local` (520), **sends cc/bcc as separate envelope fields** (523–529 — the cc/bcc drop is fixed), transmits (525–534), marks `released` (535), files a Sent copy (537–553). Divergences from `sendComposed` remain: raw un-stripped snippet (544), no `buildOutboundBody` (525–534), fresh `threadId = ids.next('thr')` (539), `confidential` ignored — see §8.1. |
| 559–569 | `search` | `parseQuery` + label-name resolver + per-message `hasAttachment`; excludes Trash (566) but not Spam. |
| 572–583 | `createLabel` / `createRule` | Label: mint id, validate the *whole* tree incl. the new label (`Invalid label nesting` on failure, 575), save. Rule: mint id, save. |
| 591–611 | `createSignature` | Read-modify-write over settings; id via injected generator (comment: never `Date.now()`/`Math.random()`); first-ever signature (or `makeDefault`) becomes the account default (605–608). |
| 614–632 | `updateSignature` | Immutable patch of `name`/`html`/`fromAddresses` (trim + filter); unknown id → `NotFoundError`. |
| 635–643 | `deleteSignature` | Filters it out; if it was the default, default falls to the first remaining or `null` (639–641). |
| 646–652 | `setDefaultSignature` | `null` clears; unknown id → `NotFoundError`. |

### `src/ports/outbound/ports.ts` (82 lines) — port interfaces

Documented as tables in §4. `Clock` 7–9, `IdGenerator` 10–12, `MailboxRepo` 14–35, `OutboundAttachment` 38–44, `OutboundPort` 46–67 (envelope incl. `cc?`, `bcc?`, `messageId?`, `inReplyTo?`, `references?`, `attachments?`), `AttachmentBlobStore` 73–82.

### `src/adapters/outbound/file-store.ts` (148 lines) — `FileMailboxRepo` (production repo)

| Lines | Item | Account |
| --- | --- | --- |
| 10–17 | `MailboxDoc` | The whole-mailbox document: `messages[]`, `drafts[]`, `labels[]`, `rules[]`, `outbox[]`, `settings`. |
| 19–28 | `emptyDoc` | Empty arrays + `structuredClone(DEFAULT_SETTINGS)`. |
| 37–41 | class + fields | `doc: MailboxDoc \| null` (in-memory cache), `writeChain: Promise<void>` (serializes writes), `filePath`. One instance owns one file; webmail is the sole writer per mailbox (comment 30–36). |
| 43–67 | `load` | Lazy read-once: parse JSON, deep-merge over `emptyDoc()` and `DEFAULT_SETTINGS` so documents written before new settings fields existed are back-filled on load; ENOENT → empty doc (brand-new mailbox). ✅ FIXED (2026-08-04): non-ENOENT read errors and corrupt/partial JSON now FAIL LOUD (throw, never cached as empty) instead of being logged-then-treated-as-empty — locked by "FAILS LOUD on a corrupt mailbox file" (file-store.test.ts:59). **No mtime re-read after first load** — the cached doc is authoritative for the process lifetime. |
| 62–72 | `persist` | Chains onto `writeChain` so writes never interleave; `mkdir -p` the parent; write `<file>.tmp` with mode `0600` then `fs.rename` over the target (atomic temp+rename). |
| 74–80 | `upsert` | Immutable upsert-by-id into a copied array. |
| 82–147 | CRUD | `messages/saveMessage/getMessage/deleteMessage` (82–97), `drafts/saveDraft/deleteDraft` (99–111), `labels/saveLabel` (113–120), `rules/saveRule` (122–129), `outbox/saveOutbox` (131–138), `getSettings` (returns `structuredClone`) / `saveSettings` (stores a clone) (140–147). Every mutation persists the full document. |

### `src/adapters/outbound/file-blob-store.ts` (97 lines) — `FileAttachmentBlobStore` (production blobs w/o S3)

| Lines | Item | Account |
| --- | --- | --- |
| 13 | `BLOB_ID = /^att_[A-Za-z0-9_-]+$/` | The ONLY valid key shape. Base64url has no `.`/`/`/`\`, so path traversal is structurally impossible for any matching string (comment 6–12). |
| 26–27 | class | Rooted at `dir`. Layout: `<dir>/<id>` raw bytes + `<dir>/<id>.json` sidecar (comment 15–25). |
| 29–37 | `path` | Regex-rejects non-minted ids **before any fs touch** (31); belt-and-suspenders: the resolved path's parent must equal `resolve(dir)` exactly (35) or throw `blob id escapes store dir`. |
| 38–40 | `metaPath` | `path(id) + '.json'`. |
| 42–46 | `writeAtomic` | temp + rename, mode `0600`. |
| 48–63 | `put` | Mints `att_` + 24 random bytes base64url (52); copies bytes (53); sha256 (54); writes **sidecar first, then bytes** so a visible `<id>` always has metadata (56–61). Returns `{id, size, sha256}`. |
| 65–89 | `get` | Malformed id → `null`, never a throw or fs touch (69); reads bytes; sidecar ENOENT tolerated with `application/octet-stream`/`attachment` fallbacks (72–83); missing bytes → `null` (86). Bytes copied out (84). |
| 91–96 | `delete` | Malformed id → silent no-op (93); `fs.rm force` on both files. |

### `src/adapters/outbound/in-memory.ts` (142 lines) — test/dev fakes + id generators

| Lines | Item | Account |
| --- | --- | --- |
| 15–68 | `InMemoryMailboxRepo` | Map-backed implementation of every `MailboxRepo` method; settings deep-cloned both ways (62–67). |
| 70 | `SentEnvelope` | `Parameters<OutboundPort['send']>[0]`. |
| 72–77 | `CapturingOutbound` | Appends envelopes to `sent[]` — the assertion surface for every send test, and the **production fallback when SMTP is unconfigured** (see smtp-relay.ts:191–202). |
| 84–113 | `InMemoryAttachmentBlobStore` | Same `att_` + 24-random-bytes id shape as the file store; bytes copied on put **and** get so no caller shares a mutable buffer (comment 79–83). |
| 115–119 | `SystemClock` | `new Date()`. |
| 121–128 | `SequentialIds` | Per-prefix counter → `prefix-N`. **Deterministic-tests-only**: resets on restart. |
| 138–142 | `RandomIds` | `prefix-<uuid>` — collision-resistant across restarts and mailboxes; the doc comment (130–137) records the production incident SequentialIds caused (restart → id collision → overwritten messages + merged threads). |

### `src/adapters/outbound/smtp-relay.ts` (219 lines) — `SmtpRelayOutbound` (production transport)

| Lines | Item | Account |
| --- | --- | --- |
| 6–10 | `DkimSignConfig` | `domainName`, `keySelector`, `privateKey` (the DNS-published key's private half). |
| 17–37 | `MailTransport` | Minimal nodemailer-Transporter subset so unit tests use an in-memory fake and never open sockets. `dkim` is per-message so each envelope signs with its own From-domain key. |
| 39–47 | `SmtpRelayConfig` | `host`, `port`, `secure` (implicit TLS vs STARTTLS), `user`/`pass` (empty for an unauthenticated loopback Postfix). |
| 53–60 | `DkimResolver` / `OutboundOptions` | Per-From-domain key lookup, injected at the composition root so this package never depends on identity-directory. |
| 62–71 | `HTML_TAG` / `toText` | Markup detection; text alternative = style-blocks stripped, tags → spaces, `&nbsp;` → space, whitespace collapsed. |
| 73–81 | `domainOf` / `wrapMsgId` | Lowercased From-domain; angle-bracket wrapping for header values. |
| 91–151 | `SmtpRelayOutbound` | `dkimFor` (97–106): resolver first; env fallback used **only when its `domainName` equals the From-domain** — never sign one domain with another's key (102–104). `send` (108–150): joins `to`/`cc` into headers, passes `bcc` separately (nodemailer keeps Bcc out of headers — envelope-only, 128–130), HTML bodies get `html` + stripped `text` (132–133), threading headers `messageId`/`inReplyTo`/`references` wrapped in `<>` (135–137), per-message `dkim` (138), attachments mapped with `cid` from `contentId` (139–148). |
| 158–169 | `readSmtpConfig` | `null` only when `SMTP_HOST` unset; port default 587, validated (163–166); `secure` = `SMTP_SECURE==='true' \|\| port===465`; **user/pass optional** so a loopback relay doesn't silently fall back to in-memory capture (comment 153–157). |
| 172–182 | `readDkimConfig` | Env single-domain key: `DKIM_DOMAIN`/`DKIM_SELECTOR`/`DKIM_PRIVATE_KEY`; accepts inline PEM or base64-encoded PEM (180). |
| 191–219 | `createOutbound` | Composition helper: no `SMTP_HOST` → **warn loudly + return `CapturingOutbound`** (mail NOT delivered, 197–201); else build a nodemailer transport (auth only when both user+pass present, 203–208), log the active path incl. DKIM mode (211–214), return `SmtpRelayOutbound` with injected resolver + env fallback. |

### `src/index.ts` (66 lines) — public surface + demo factory

Re-exports every domain module, the service, port types, all adapters (1–36). `createMailbox(overrides)` (47–66): in-memory-everything factory with defaults `SystemClock`, `SequentialIds`, `owner: 'me@acme.com'` — used by tests and as the building block `mailboxFor()` overrides in webmail (which swaps in `FileMailboxRepo` + `RandomIds` + real blobs/outbound).

### Tests (see §7 for the invariants)

`tests/unit/mailbox.test.ts` (344), `threading.test.ts` (186), `attachments.test.ts` (211), `inline-images.test.ts` (89), `file-store.test.ts` (108), `file-blob-store.test.ts` (98), `id-uniqueness.test.ts` (99), `signatures.test.ts` (100), `smtp-relay.test.ts` (186), `quota.test.ts` (34).

### Other files

`README.md` — CAP-MBX §4.14, SYS-MBX-001…009, hexagonal-architecture boilerplate. `package.json` / `tsconfig.json` / `vitest.config.ts` — standard workspace build/test config.

---

## 2. Domain model

### StoredMessage (`domain/message.ts:19–37`)

| Field | Type | Invariant / meaning |
| --- | --- | --- |
| `id` | `string` | Unique per mailbox. Prod uses `RandomIds` (`msg-<uuid>`); collision = silent overwrite (id-uniqueness.test.ts:73–98). |
| `threadId` | `string` | Conversation key. New threads root at `messageIdHeader` (message.ts:103) — except `processOutbox`, which mints `thr-…` (§8.1). |
| `folder` | `string` | One of `SYSTEM_FOLDERS` in practice; `Starred` is virtual — never stored as a folder (mailbox-service.ts:198–200). |
| `from` / `to[]` | `string` | Addresses as given. cc/bcc recipients are deliberately **kept off the stored To line** (mailbox-service.ts:285–286). |
| `subject` | `string` | Raw; normalized only for threading. |
| `snippet` | `string` | ≤140 chars, tag-stripped at write time on the receive/sendComposed/reply paths (mailbox-service.ts:148–152, 321–325, 456–460). |
| `body` | `string` | HTML or plain text. The webmail actions sanitize before it reaches the service (mail-actions.ts:114, 157). |
| `receivedAt` | ISO string | Also used as the Sent timestamp and the recall-window anchor (mailbox-service.ts:248). |
| `read` / `starred` | `boolean` | Flags. |
| `labelIds[]` | `string[]` | Set-semantics (addLabel unions, mailbox-service.ts:256). |
| `snoozedUntil?` | ISO string | Set by `snooze`; nothing un-snoozes automatically (§8.10). |
| `messageIdHeader` | `string` | RFC 5322 Message-ID (no angle brackets). Stamped on the wire on send (mailbox-service.ts:317). |
| `references[]` | `string[]` | Threading chain; replies carry `[...original.references, original.messageIdHeader]` (mailbox-service.ts:440). |
| `attachments?` | `AttachmentMeta[]` | Metadata only; bytes in the blob store. |

### AttachmentMeta (`domain/message.ts:7–16`)

| Field | Type | Invariant |
| --- | --- | --- |
| `id` | `string` | Opaque, unguessable (`att_…`), used in serving URLs. |
| `blobId` | `string` | Key into `AttachmentBlobStore` (equal to `id` on the receive path, mailbox-service.ts:129). |
| `filename` / `contentType` / `size` / `sha256` | — | Original declared values; serving layer re-derives what is safe (attachments route, §6). |
| `inline` | `boolean` | Author hint only. |
| `contentId?` | `string` | `cid:` for inline images. |

### Thread (`domain/message.ts:106–113`) — derived, never persisted

`threadId`, `subject` (earliest message's), `messages` (sorted by `receivedAt` asc), `lastActivityAt`, `unread`, `hasAttachment`.

### Draft (`domain/compose.ts:5–14`) and OutboxEntry (`compose.ts:24–39`)

| OutboxEntry field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | `out-…`; also seeds the released message's `messageIdHeader` (`<id>@local`, mailbox-service.ts:520). |
| `draftId` | `string` | Provenance. |
| `to[]` / `cc?[]` / `bcc?[]` | `string[]` | cc/bcc optional — legacy entries lack them (compose.ts:28–31); `queueForSend` copies them from the draft (58–59). |
| `subject` / `body` | `string` | Frozen at queue time. |
| `state` | `OutboxState` | `undo_hold` → (`canceled` \| `released`), `scheduled` → same. |
| `dueAt` | ISO | `scheduledAt` or `now + undoWindow` (compose.ts:53). |
| `confidential?` | `ConfidentialOptions` | Carried, never enforced (§8.1). |
| `attachments?` | `AttachmentMeta[]` | Hydrated at release. |

### Label / Rule / MailboxSettings / Signature / PoolUsage

As tabled in §1 (folders.ts:17–23, rules.ts:22–28, settings.ts:22–39, quota.ts:15–19). Key invariants: label trees are acyclic with existing parents (folders.ts:30–44, enforced at `createLabel`); rule conditions AND; signature ids never wall-clock-derived (mailbox-service.ts:588–590).

---

## 3. Application logic — `MailboxService`

All methods on `MailboxService` (`src/application/mailbox-service.ts:101–653`). Errors come from `@email-platform/domain-core` (`NotFoundError`, `PermissionDeniedError`, `ValidationError`).

### `receive(inbound)` — 105–193
1. Load **all** messages (107) — threading needs the full corpus.
2. `receivedAt = inbound.receivedAt ?? clock.now()` (107).
3. `resolveThreadId` with owner scoping (109–119) — References first, correspondent-scoped subject fallback second, new thread third.
4. Store each raw-byte attachment via `blobs.put` and build `AttachmentMeta` with `id = blobId` (121–137).
5. Build the message: folder `Inbox`, unread, snippet = tag-strip → collapse whitespace → trim → slice 140 (146–152).
6. `applyRules` over stored rules; overlay folder/labels/read/star (163–171); save (172).
7. For each rule `forwardTo`: `outbound.send({from: owner, to:[fwd], subject, body})` (174–181) — note: forwards carry **no attachments, no threading headers** (§8.6).
8. If `vacationActive(settings.vacation, now)`: auto-reply to `inbound.from` with the vacation subject/message (183–191) — every time, no dedupe (§8.5).
9. Returns the stored message.

Edge cases: no `references` → subject fallback can still thread (same correspondent only); empty subject skips the fallback entirely (message.ts:96); rules run on the *pre-rule* message snapshot; the vacation reply goes through the outbound port even when that is `CapturingOutbound`.

### `listFolder(folder)` — 195–202
`Starred` = starred ∧ folder ≠ Trash across all folders; otherwise exact `folder` match; grouped into threads (latest-first).

### `getThread(threadId)` — 204–209
Filters + groups; `NotFoundError('Thread not found')` when no messages.

### Flag/move family — 222–257
All go through `mutate` (load → pure copy → save). `snooze` both stamps `snoozedUntil` and moves to `Snoozed` (253). `addLabel` set-unions (256). `archive`/`trash` are folder moves — nothing is deleted.

### `deleteMessage(id)` — 242–251 (undo-send recall)
Idempotent on missing id. Otherwise deletable **only** when `from === owner ∧ folder === 'Sent' ∧ (now − receivedAt) ≤ 10 min`; else `PermissionDeniedError('Message is not recallable')`. This is the IDOR guard the compose/reply "Undo" toast relies on (mail-actions.ts:187–195).

### `saveDraft(input)` — 267–280
Defaults empty lists/strings; mints `draft-…` id when absent; stamps `updatedAt`.

### `sendComposed(input)` — 287–346
1. Filter falsy recipients from to/cc/bcc (295–297); `ValidationError('Add at least one recipient')` when `to` is empty (298).
2. `assertAttachmentSize` (25 MiB over metadata sizes, 299).
3. Hydrate file attachments from blobs (301) — a missing blob **fails the send** (`NotFoundError`, hydrateAttachments:89), unlike inline-image blobs which skip silently.
4. `buildOutboundBody` (302): rewrite `/api/images/<id>` and base64 `data:` images to `cid:` + inline attachments (366–407); the running byte total shares the 25 MiB cap (395–398).
5. Mint `messageIdHeader = msg-…@local`; `threadId = messageIdHeader` (306–307) — a fresh compose never subject-matches into an existing conversation (test mailbox.test.ts:300–312).
6. Transmit: `outbound.send({from: owner, to, cc?, bcc?, subject, body: outboundBody, messageId, attachments?})` (309–319).
7. File the Sent copy: **original** body (not the cid-rewritten one), tag-stripped snippet, `read: true`, empty references, cc/bcc off the To line (327–345).

### `reply(originalMessageId, input)` — 415–481
Same shape as `sendComposed` plus: original must exist (`NotFoundError`, 427); wire envelope carries `messageId` + `inReplyTo: original.messageIdHeader` + `references = original.references ⧺ [original.messageIdHeader]` (450–453); Sent copy joins `original.threadId` (464) and stores the same references chain (475–476) so cross-mailbox round-trips re-thread (threading.test.ts:100–136).

### `send(draftId, opts)` — 483–505 (queue, not transmit)
Draft lookup (`NotFoundError`), then `queueForSend`: `scheduled` when `scheduledAt` given, else `undo_hold` for `undoWindowSeconds ?? 15`. Saves the `OutboxEntry` and returns it. **Nothing transmits until `processOutbox` runs — now called every 60 s by the webmail background pump (§6, §8.4 ✅ FIXED 2026-08-04).**

### `undoSend(outboxId)` — 507–512
`canUndo` gate (state + dueAt in future) → save `canceled`, return `true`; else `false` (missing, already released, or window passed).

### `processOutbox()` — 515–556
For each `dueForRelease` entry: hydrate attachments; `messageIdHeader = <entry.id>@local`; **cc/bcc filtered and passed as separate envelope fields** (523–529, comment cites the sendComposed contract; FIXED bug — see §8.1); transmit; mark `released`; file a Sent copy with `threadId = ids.next('thr')`, raw `entry.body.slice(0,140)` snippet, empty references (537–553). Returns the released entries. Divergences from the interactive send paths are catalogued in §8.1.

### `search(query)` — 559–569
`parseQuery` → `matchesQuery` per message with a label-name resolver and per-message `hasAttachment`; Trash excluded (566), Spam included.

### `createLabel(name, color, parentId)` — 572–578
Mints `lbl-…`; validates the *resulting* tree (cycle/missing-parent → plain `Error('Invalid label nesting')`); saves.

### `createRule(rule)` — 579–583
Mints `rule-…`; saves. No validation of condition/action shape beyond types.

### Signature CRUD — 591–652
`createSignature`: trims name, normalizes fromAddresses, first-ever or `makeDefault` becomes account default. `updateSignature`: immutable patch, `NotFoundError` on unknown id. `deleteSignature`: re-homes the default to the first remaining signature or `null`. `setDefaultSignature`: `null` clears, unknown id `NotFoundError`. All are read-modify-write over the settings blob.

---

## 4. Ports & adapters

### Ports (`src/ports/outbound/ports.ts`)

| Port | Lines | Methods | Purpose |
| --- | --- | --- | --- |
| `Clock` | 7–9 | `now(): Date` | Injectable time. |
| `IdGenerator` | 10–12 | `next(prefix?): string` | Injectable ids. |
| `MailboxRepo` | 14–35 | messages/saveMessage/getMessage/deleteMessage; drafts/saveDraft/deleteDraft; labels/saveLabel; rules/saveRule; outbox/saveOutbox; getSettings/saveSettings | Whole-mailbox persistence for one user. No label/rule delete methods exist. |
| `OutboundPort` | 46–67 | `send(envelope)` | Transport hand-off. Envelope: `from`, `to[]`, `cc?[]` (visible header), `bcc?[]` (envelope-only, never a header), `subject`, `body`, `messageId?`, `inReplyTo?`, `references?[]`, `attachments?: OutboundAttachment[]`. |
| `AttachmentBlobStore` | 73–82 | `put(bytes, {contentType, filename})` → `{id, size, sha256}`; `get(id)`; `delete(id)` | Content-addressable byte store behind opaque unguessable ids (SYS-MBX-003). |

`OutboundAttachment` (38–44): raw `content: Uint8Array` + `filename/contentType/inline?/contentId?` — the SMTP adapter has no blob store, so bytes travel hydrated.

### Adapters

| Adapter | File | Implements | Used by |
| --- | --- | --- | --- |
| `FileMailboxRepo` | file-store.ts | `MailboxRepo` | **Production** (webmail `mailboxFor` when `MAILBOX_STORE_DIR` is set — platform.ts:512–514). |
| `InMemoryMailboxRepo` | in-memory.ts:15–68 | `MailboxRepo` | Tests; webmail demo profile (no store dir). |
| `FileAttachmentBlobStore` | file-blob-store.ts | `AttachmentBlobStore` | **Production without S3** (platform.ts:266–269). |
| `S3AttachmentBlobStore` | `apps/webmail/lib/s3-blob-store.ts` (app-side) | `AttachmentBlobStore` | Production with `MEDIA_S3_BUCKET` (platform.ts:257–263). |
| `InMemoryAttachmentBlobStore` | in-memory.ts:84–113 | `AttachmentBlobStore` | Tests. |
| `SmtpRelayOutbound` | smtp-relay.ts:91–151 | `OutboundPort` | **Production** via `createOutbound` when `SMTP_HOST` is set (platform.ts:477; compose sets `SMTP_HOST: postfix`, docker-compose.prod.yml:25). |
| `CapturingOutbound` | in-memory.ts:72–77 | `OutboundPort` | Tests; **silent production fallback** when SMTP unconfigured (smtp-relay.ts:197–201, with a startup warning). |
| `SystemClock` | in-memory.ts:115–119 | `Clock` | Production + demo. |
| `SequentialIds` | in-memory.ts:121–128 | `IdGenerator` | Deterministic tests ONLY — restart collisions corrupt durable data (id-uniqueness.test.ts:73–98). |
| `RandomIds` | in-memory.ts:138–142 | `IdGenerator` | **Production** (platform.ts:523). |

---

## 5. Persistence ("DB") schema

**This platform has no database.** All mailbox durability is file-backed JSON under a data volume (in prod compose, `/data` — `MAILBOX_STORE_DIR: /data/mailboxes`, `deploy/compose/docker-compose.prod.yml:23`).

### 5.1 `FileMailboxRepo` — one JSON document per user

- **Path pattern:** `<MAILBOX_STORE_DIR>/<safeName(email)>.json`, where `safeName` lowercases and replaces every char outside `[a-z0-9._+-]` with `_` (`apps/webmail/lib/platform.ts:503–505`, wiring at 512–514). Env: `MAILBOX_STORE_DIR` (no in-package default — with it unset webmail falls back to `InMemoryMailboxRepo`, i.e. the demo profile). Prod default via compose: `/data/mailboxes`.
- **Keying:** one file = one mailbox owner (email). Inside the file, every collection is an array keyed by each record's `id` (upsert-by-id, file-store.ts:74–80).
- **Full document shape** (`MailboxDoc`, file-store.ts:10–17):

```ts
interface MailboxDoc {
  messages: StoredMessage[];   // domain/message.ts:19–37
  drafts:   Draft[];           // domain/compose.ts:5–14
  labels:   Label[];           // domain/folders.ts:17–23
  rules:    Rule[];            // domain/rules.ts:22–28
  outbox:   OutboxEntry[];     // domain/compose.ts:24–39
  settings: MailboxSettings;   // domain/settings.ts:29–39
}
```

Example on-disk record (one message inside `messages`, plus the surrounding document):

```json
{
  "messages": [
    {
      "id": "msg-7c9f6d2e-1b1a-4b58-9f6e-0c2a8f0f5e11",
      "threadId": "orig-message@partner.com",
      "folder": "Inbox",
      "from": "ada@partner.com",
      "to": ["syamraju@oxium.org"],
      "subject": "Q3 roadmap review",
      "snippet": "Can we sync on the Q3 roadmap this week?",
      "body": "<p>Can we sync on the Q3 roadmap this week?</p>",
      "receivedAt": "2026-08-01T09:15:00.000Z",
      "read": false,
      "starred": false,
      "labelIds": [],
      "messageIdHeader": "orig-message@partner.com",
      "references": [],
      "attachments": [
        {
          "id": "att_Zx8jQ2WkQ0a5cM1nT7uVbA3pR9sD4fGh",
          "blobId": "att_Zx8jQ2WkQ0a5cM1nT7uVbA3pR9sD4fGh",
          "filename": "roadmap.pdf",
          "contentType": "application/pdf",
          "size": 48213,
          "inline": false,
          "sha256": "2cf24d…9824"
        }
      ]
    }
  ],
  "drafts": [],
  "labels": [{ "id": "lbl-1", "name": "Newsletters", "color": "#e5484d", "parentId": null }],
  "rules": [],
  "outbox": [],
  "settings": {
    "signatureHtml": "",
    "signatures": [{ "id": "sig-…", "name": "Work", "html": "<p>Best, S</p>", "fromAddresses": ["syamraju@oxium.org"] }],
    "defaultSignatureId": "sig-…",
    "vacation": { "enabled": false, "subject": "", "message": "" },
    "autoForward": { "enabled": false, "keepCopy": true },
    "theme": "system",
    "locale": "en-US",
    "keyboardShortcuts": true
  }
}
```

- **Write semantics:** every mutation rewrites the whole document — `JSON.stringify(doc, null, 2)` to `<file>.tmp` with mode `0600`, then atomic `fs.rename` over the target (file-store.ts:66–69). Writes are serialized through a `writeChain` promise so concurrent async mutations in one process never interleave (63–71). **Load-once cache:** the document is read on first access and cached for the process lifetime (43–60); there is *no* mtime-aware re-read — correctness relies on webmail being the **sole writer** per mailbox file (comment 30–36; this is why the inbound daemon POSTs to webmail instead of writing files, `apps/webmail/app/api/inbound/route.ts:68–74`). Missing files (ENOENT) degrade to an empty doc — ✅ FIXED (2026-08-04): unreadable or corrupt files no longer do; `load()` now fails loud on non-ENOENT errors and bad JSON so a persist can never clobber real mail with an empty doc (test "FAILS LOUD on a corrupt mailbox file", file-store.test.ts:59); settings are default-merged on load so pre-existing blobs gain new fields (proven by file-store.test.ts:96–107).
- **Production vs tests:** production uses `FileMailboxRepo` + `RandomIds` (platform.ts:512–524); unit tests use `InMemoryMailboxRepo` + `SequentialIds` (index.ts:47–66), except file-store/id-uniqueness tests which exercise the real file adapter against tmp files.

### 5.2 `FileAttachmentBlobStore` — two files per blob

- **Path pattern:** `<ATTACHMENT_STORE_DIR>/<id>` (raw bytes) + `<ATTACHMENT_STORE_DIR>/<id>.json` (sidecar). Env resolution in webmail: `ATTACHMENT_STORE_DIR`, else `<MAILBOX_STORE_DIR>/../attachments`, else `/data/attachments` (platform.ts:266–269). Only used when `MEDIA_S3_BUCKET` is unset; with S3 configured the `S3AttachmentBlobStore` takes over the same port.
- **Keying:** minted opaque id `att_<24-random-bytes-base64url>` (file-blob-store.ts:52); the `BLOB_ID` regex is the single filesystem choke point (13, 29–37) — traversal-shaped ids are rejected as invalid/not-found for `get`/`delete`/`path` (69, 93, 31).
- **Sidecar shape:** `{"contentType": "image/png", "filename": "sig.png"}` (58–59). Example pair on disk:

```
/data/attachments/att_Zx8jQ2WkQ0a5cM1nT7uVbA3pR9sD4fGh        (raw bytes)
/data/attachments/att_Zx8jQ2WkQ0a5cM1nT7uVbA3pR9sD4fGh.json   {"contentType":"application/pdf","filename":"roadmap.pdf"}
```

- **Write semantics:** both files written atomically (temp + rename, `0600`, 42–46); **sidecar before bytes** so a visible `<id>` always has metadata (56–61). No dedup — content-addressing is by random id, not hash (the `sha256` is returned for integrity metadata only). Missing sidecar on read degrades to `application/octet-stream`/`attachment` (72–83).
- **Shared store:** the same blob dir backs mail attachments, editor images (`/api/images`), chat and calendar `.ics` parts — one `AttachmentBlobStore` instance on `platform.blobs` (platform.ts:257–269), which is why the traversal guard protects "EVERY subsystem that shares this store" (file-blob-store.ts:6–12).

### 5.3 In-memory adapters

`InMemoryMailboxRepo`, `InMemoryAttachmentBlobStore`, `CapturingOutbound` hold data only for the process lifetime — used by tests and by webmail's demo profile (no `MAILBOX_STORE_DIR`).

---

## 6. UI flow (webmail wiring)

All paths under `/Users/syamraju/Projects/Mailbox/email-platform/apps/webmail/`.

### Composition root — `lib/platform.ts`
- `buildShared()` (254–497) constructs one process-wide `Shared` on `globalThis` (499–500, HMR-safe): the blob store (S3 or file, 257–269), the per-domain `dkimResolver` reading the admin-console-written domains store (285–293), and `outbound: createOutbound(process.env, { dkimResolver })` (477) — i.e. **the production outbound transport is `SmtpRelayOutbound` from this package**, pointed at the compose-file Postfix (`SMTP_HOST: postfix`).
- `mailboxFor(email)` (508–529): lazily creates + caches `{service, repo}` per lowercased owner. Durable profile: `new FileMailboxRepo(`${MAILBOX_STORE_DIR}/${safeName(email)}.json`)` + shared blobs + shared outbound + `RandomIds`. Demo profile: `InMemoryMailboxRepo`.
- `platform.mailbox` / `platform.repo` getters (590–595) resolve the **signed-in user's** mailbox per request from the session cookie (`currentEmail`, 531–535); unauthenticated access throws.
- Other in-app consumers of the same service: calendar iMIP sends as the user via `sendComposed` (165–193), calendar reminders deliver via `receive` straight into the organizer's inbox (228–252), the documents notifier sends via `sendComposed` (419–427), demo seeding via `receive` (674–716).

### Read path — folder & thread pages
- `app/mail/[folder]/page.tsx` (server component, `dynamic = 'force-dynamic'`): validates the folder with `isSystemFolder` (61); marks the open thread's messages read *before* building the list so read state is consistent (71–83); `platform.mailbox.search(q)` for queries vs `platform.mailbox.listFolder(folder)` (88–121); resolves the viewer's signature with `resolveSignature(settings, platform.owner)` and passes `signatureHtml` into `ThreadView` (142–146, 266) — this is how signatures reach outgoing mail: the *client* pre-seeds the reply editor (`components/thread-view.tsx:195` builds `signatureBlock`), the server send path never appends one (§8.3). Reading-pane bodies get `rewriteCidReferences` (cid → `/api/attachments/...` URLs) and `visibleAttachmentViews` (180–182, from `lib/attachment-view.ts`); `.ics` attachments become invite cards (164–171).
- `app/mail/thread/[id]/page.tsx` mirrors this for the standalone thread route (resolveSignature at 31).

### Send path — compose & reply
- `components/compose-window.tsx`: `useFormState(sendMail)` (55–56); on success shows "Sent · Undo" and `undoReply(sentId)` (113). Signature options come from `lib/signature-options.ts` (`signatureHtmlFor`, seeded at 81).
- `components/inline-reply.tsx`: `useFormState(submitReply, …)` (45).
- `lib/mail-actions.ts` (server actions):
  - `persistAttachments` (29–95): uploads + org-doc picks → `platform.blobs.put`, enforcing ≤50 files and the 25 MB *encoded* cap (`ceil(raw/3)*4`, 17–19); org docs are scoped to the sender's organisation, fail-closed (60–74); on any failure `discardBlobs` deletes what was stored (90–93, 98–100).
  - `sendMail` (102–136): parses comma lists for to/cc/bcc, **sanitizes body** with `sanitizeEmailHtml` (114), calls `platform.mailbox.sendComposed`, `revalidatePath('/mail','layout')`, increments `outbound_sent_total`/`outbound_failed_total`, returns `sentId` for the undo toast.
  - `submitReply` (147–184): same shape via `platform.mailbox.reply(messageId, …)`; also rejects empty text-stripped bodies (164–165).
  - `undoReply` (187–195): `platform.mailbox.deleteMessage(sentId)`, swallowing recall-expired errors, then revalidates.
  - Organize actions: `starMessage/archiveMessage/trashMessage/markThreadRead` (307–329), thread-level `starThread/archiveThread/trashThread/markThreadReadByThread/snoozeThread` (332–388), `labelThread` (create-or-apply, 393–410), `updateSettings` (412–435, deliberately preserving legacy `signatureHtml`), signature CRUD actions (448–514). Every mutation ends in `revalidatePath('/mail', …)`.
  - Autocomplete: `suggestRecipients` (207–226) mixes Sent-folder recents with contacts; `searchSuggest` (252–305) powers the palette via `platform.mailbox.search`.

### Receive path — inbound SMTP → HTTP → `receive()`
1. `services/inbound-security/src/daemon.ts` (standalone daemon, container `inbound`, port 25 via compose 88–96): accepts SMTP, runs the inbound-security pipeline, then POSTs the deliverable envelope to `WEBMAIL_INBOUND_URL` with header `x-inbound-secret` (33–41); logs webmail's filing verdict, especially delivered=0 (44–56).
2. `app/api/inbound/route.ts`: shared-secret gate (`INBOUND_SECRET`, 76–79); payload validation; base64 attachment decode with round-trip verification and a 30 MiB total cap (42–65, constant at 7); recipients filtered to **provisioned active users** (100–110); per recipient `mailboxFor(rcpt).service.receive({...})` (112–123) — webmail being the sole mailbox writer is what makes the load-once `FileMailboxRepo` cache safe; drops are counted + warn-logged because they are silent mail destruction (126–138).

### Serving paths
- `/api/attachments/[messageId]/[attachmentId]` (route.ts:63–107): auth required; attachment id shape-checked (`att_…`, 8, 73); the meta is located **on the message** so serving is mailbox-scoped (75–81); content-type/disposition are re-derived, never echoed for risky types — SVG/HTML/XML always download as octet-stream, PDFs force download on top-level navigation (`Sec-Fetch-Dest`), everything served with nosniff + a sandboxing CSP + CORP + no-store (12–51, 95–106).
- `/api/images` POST (route.ts:41–92): editor image upload (file or dataUrl), raster-only allowlist, 5 MB cap, returns `/api/images/<id>` — the URLs `buildOutboundBody` later rewrites to `cid:` on send.
- `/api/images/[id]` GET (route.ts:24–57): authenticated, id shape-checked, raster-type allowlist enforced against the *stored* type, same hardening headers.

### What is NOT wired
`saveDraft`, `send` (outbox), `undoSend`, `bulk` and `renderTemplate` have **no callers anywhere in `apps/`** (verified by grep across the repo). ✅ FIXED (2026-08-04): `processOutbox` now has one — the webmail 60 s background pump (`apps/webmail/lib/platform.ts:327-332`) releases due scheduled/undo-hold sends for every mailbox loaded since boot. The product's "undo" is still the *post-transmission recall* (`deleteMessage` within 10 min), not the pre-transmission hold. See §8.4.

---

## 7. Tests & enforced invariants

| Test file | Invariants locked in |
| --- | --- |
| `tests/unit/mailbox.test.ts` (344) | Subject normalization + References threading collapse a reply into one thread (14–37); subject fallback threads same-correspondent replies (39–64); star survives archiving and `Starred` is cross-folder (67–85); rules label + skip-inbox→Archive + mark-read (87–107); outbox hold: nothing transmits inside the undo window, releases when due, Sent copy filed (109–125); **released scheduled sends deliver cc/bcc as separate envelope fields and keep them off the stored To line** (127–150) and omit the fields entirely when absent (152–160) — the regression lock for the fixed cc/bcc drop; undoSend cancels a held message permanently (162–170); template rendering (172–176); search operators + `is:unread` (179–203); reply threads into the original conversation, transmits, snippet tag-stripped, undo deletes the Sent copy (205–239); reply cc/bcc separate fields (241–264); sendComposed files Sent, cc/bcc envelope fields, undo (267–291); empty recipient rejection (293–298); a fresh compose never subject-matches into an existing thread (300–312); recall refuses non-own/non-Sent messages and is idempotent on missing ids (314–325); vacation auto-reply fires (328–344). |
| `tests/unit/threading.test.ts` (186) | The participant-scoped threading regression suite: two unrelated senders sharing a subject do NOT merge (19–39); References beat differing subjects (41–59); same-correspondent subject fallback still threads (61–78); reply stamps Message-ID/In-Reply-To/References on the wire (80–98); full cross-mailbox round-trip re-threads via the wire Message-ID (100–136); `resolveThreadId` requires correspondent overlap for the fallback (138–185). |
| `tests/unit/attachments.test.ts` (211) | Blob ids are opaque `att_…`, sha256 stable, bytes copied out (13–25); inbound attachments stored + findable via `has:attachment` (27–51); reply/sendComposed hydrate real bytes to transport and keep metas on the Sent copy (53–109); inline `/api/images` blob → cid attachment + body rewrite while the Sent copy keeps the original body (113–137); base64 data URI embedding (139–152); external https images untouched (154–161); missing blob = src untouched, nothing embedded, send does not fail (163–170); reply embeds inline images alongside file attachments (172–210). |
| `tests/unit/inline-images.test.ts` (89) | Detection of relative/absolute blob URLs and the four raster data-URI types; `cid:`/http(s)/non-image data URIs ignored (39–48); quote-style + attribute-order tolerance; rewrite preserves quotes, touches only the matching img (65–88). |
| `tests/unit/file-store.test.ts` (108) | Mail survives a repo restart (41–47); upsert-by-id + delete (49–57); absent file → empty + default settings (59–64); settings and managed signatures round-trip (66–94); **older on-disk settings blobs are default-merged (back-filled) on load** (96–107). |
| `tests/unit/file-blob-store.test.ts` (98) | Byte+metadata round-trip with stable sha256 (23–38); restart survival (40–49); unknown/deleted ids → null (51–57); copy-out isolation (59–68); **path-traversal ids can never read or delete outside the store dir** — the arbitrary-file-primitive regression test (73–97). |
| `tests/unit/id-uniqueness.test.ts` (99) | `RandomIds` + `FileMailboxRepo` across a modeled process restart: no overwrite, no thread merge (43–71); and the demonstration that `SequentialIds` DOES collide on restart and silently destroys a message (73–98) — the reason production must never use SequentialIds. |
| `tests/unit/signatures.test.ts` (100) | Signature CRUD: unique generated ids, first-created becomes default (14–28); immutable update + unknown-id rejection (30–41); delete re-homes the default (43–52); set/clear default (54–62); `resolveSignature` precedence: address-scoped (case-insensitive) > default > legacy `signatureHtml` migration, null when nothing applies, managed signatures suppress legacy (65–99). |
| `tests/unit/smtp-relay.test.ts` (186) | Plain-text envelope mapping (25–42); **Cc is a visible header, Bcc envelope-only, neither merged into To** (44–58); cc/bcc omitted when absent (60–66); HTML bodies get a stripped text alternative (68–79); env parsing: unconfigured → CapturingOutbound, loopback (host-only, no auth) still builds a REAL relay (83–98), port default/465-TLS/invalid-port (100–125); DKIM env config incl. base64 PEM (128–148); **per-domain DKIM: resolver signs each From-domain with its own key; the env fallback is used only when its domain matches — never cross-domain signing; resolver beats fallback; unsigned when no key** (151–185). |
| `tests/unit/quota.test.ts` (34) | Tier×seat pool sizing; ok/warning/critical/over ladder; days-to-full projection; `canStore` boundary (SYS-NFR-004). |

App-level tests that also lock mailbox behavior: `apps/webmail/test/inbound-route.test.ts` (inbound route auth/decoding/drop behavior), `apps/webmail/test/inline-image.test.tsx`, `mail-actions-sanitize.test.tsx`, `signature-manager.test.tsx` (see `docs/traceability/matrix.yaml:483–554`).

---

## 8. Risks, gaps, TODOs

1. **`processOutbox` still diverges from `sendComposed`/`reply`** (mailbox-service.ts:515–556):
   - **cc/bcc drop — FIXED.** Current code state verified: `OutboxEntry` carries `cc?`/`bcc?` (compose.ts:28–31), `queueForSend` copies them from the draft (compose.ts:58–59), and `processOutbox` sends them as separate envelope fields (mailbox-service.ts:523–529). Locked by mailbox.test.ts:127–160. Legacy entries persisted before the fields existed simply have them `undefined` (documented optional).
   - **Snippet not tag-stripped:** `entry.body.slice(0, 140)` (544) vs the strip-then-slice used everywhere else (148–152, 321–325, 456–460) — an HTML draft released from the outbox leaks raw markup (`<p sty…`) into the list snippet.
   - **No inline-image cid embedding:** `buildOutboundBody` is never called (525–534 send `entry.body` verbatim), so `/api/images/<id>` and `data:` images in a scheduled/held send render blank at external recipients — exactly the bug the interactive paths fixed.
   - **Fresh threadId:** the Sent copy gets `threadId = ids.next('thr')` (539) instead of `threadId = messageIdHeader` as in `sendComposed` (307). A far-side reply still threads correctly (References → messageIdHeader lookup returns that copy's threadId), but the convention is inconsistent and the Sent copy can never subject-match anything.
   - **`confidential` not applied at release:** the options ride the entry (compose.ts:37, mailbox-service.ts:501) but nothing reads them at 515–556 — no expiry, no no-forward, no passcode anywhere in the platform.
2. **Two different "undo" durations:** the 15 s pre-transmission hold (`DEFAULT_UNDO_WINDOW_SECONDS`, compose.ts:41) vs the 10 min post-transmission recall (`UNDO_WINDOW_MS`, mailbox-service.ts:59). The product uses only the latter; if the outbox path is ever wired, the UX will present two unrelated "undo" semantics.
3. **`resolveSignature` is never called on the server send path.** It is pure + fully tested (settings.ts:71–100, signatures.test.ts) and the webmail UI uses it to *pre-seed* the reply/compose editor (`app/mail/[folder]/page.tsx:145`, `app/mail/thread/[id]/page.tsx:31`, `components/thread-view.tsx:195`), but `sendComposed`/`reply`/`processOutbox` never append a signature — an API caller bypassing the UI sends unsigned, and outbox releases drop whatever the UI would have added.
4. **The draft/outbox surface is mostly unwired.** No caller of `saveDraft`, `send`, `undoSend`, or `bulk` exists in `apps/` (grep-verified), and the `Drafts` system folder is always empty (drafts live in `doc.drafts`, and nothing lists them). ✅ FIXED (2026-08-04): `processOutbox` now has a production caller — the webmail 60 s background pump (`apps/webmail/lib/platform.ts:327-332`) calls `processOutbox()` for every loaded mailbox alongside `fireDueReminders`, so due scheduled/undo-hold sends release (scope: mailboxes loaded by `mailboxFor` since boot).
5. **Vacation responder has no loop protection:** `receive` auto-replies to every inbound message while active (183–191) — no per-correspondent dedupe, no `Auto-Submitted` suppression, no rate limit; two vacationing mailboxes could ping-pong.
6. **Rule forwards are lossy:** `forwardTo` sends only `{from: owner, to, subject, body}` (175–180) — no attachments, no threading headers, no Sent-copy record; a forwarded HTML body with `/api/images` references will render blank externally (no `buildOutboundBody` here either).
7. **`autoForward` setting is dead:** defined (settings.ts:11–15) and defaulted, but no code path consults it (grep-verified across apps/services).
8. **Quota model unenforced:** `canStore`/`evaluatePool` (quota.ts) have no callers outside their tests — `receive` files unbounded mail regardless of pool state (SYS-NFR-004 is model-only today).
9. **`renderTemplate` unwired:** pure + tested, no production caller.
10. **Nothing un-snoozes:** `snooze` moves to `Snoozed` with a timestamp (252–254), but no pump returns messages to Inbox at `snoozedUntil`; the folder page merely lists them.
11. **Trash is never purged** and `deleteMessage` is intentionally restricted to the recall path — no retention/emptying mechanism exists (SYS-MBX-009's evidence is a config template only, matrix.yaml:549–554).
12. **Search includes Spam** (only Trash is excluded, mailbox-service.ts:566) — arguably intended, but differs from most mail UIs.
13. **`FileMailboxRepo` is load-once:** any second writer to a mailbox file (another process, manual edit) is invisible until restart and will be clobbered by the next persist (file-store.ts:43–72). Safe only under the documented sole-writer topology (inbound daemon → HTTP → webmail).
14. **`CapturingOutbound` production fallback:** with `SMTP_HOST` unset, sends "succeed" into memory (smtp-relay.ts:197–201). The startup warning is the only guard against a deployment silently swallowing all outbound mail.
15. Minor: `search` label matching resolves ids→names but falls back to the raw id (search.ts:63), so `label:lbl-3` also matches — harmless but unspecified; `MailboxRepo` has no delete for labels/rules (ports.ts:24–28), so those are append/update-only.
