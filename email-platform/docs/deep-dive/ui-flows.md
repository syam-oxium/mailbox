# Deep dive: end-to-end UI flows

> Verified against `apps/webmail`, `apps/admin-console`, `services/*`, and `deploy/compose` on
> 2026-08-04. Paths are repo-relative; `wm:` = `apps/webmail`, `adm:` = `apps/admin-console`.
> Every page is `force-dynamic` server-rendered; **writes are server actions returning
> `{ ok, message }`** (large binary payloads use Route Handlers instead). There is no
> `middleware.ts` — every route/action does its own `getActor()` session check.
>
> **Two realtime regimes coexist.** Chat/huddle are push (SSE + WebSocket). **Mail is not**:
> the folder pages are dynamic server renders with a manual refresh button
> (`wm:components/list-refresh.tsx` → `router.refresh()`), so new mail appears on navigation,
> action-driven revalidation, or explicit refresh — there is no mail poller and no mail SSE.

---

## 1. Login / session (webmail)

1. `GET /login` → `wm:app/login/page.tsx` renders the credential form.
2. Submit → server action `login` (`wm:lib/actions.ts:9`): looks the user up via
   `platform.identity.service.listUsers()`, verifies against
   `platform.credentials.verify(email, password)` — the mtime-aware `FileCredentialStore`
   over `/data/credentials.json`, so an account provisioned in the admin console seconds ago
   works. Errors are **generic** (anti-enumeration).
3. On success: `platform.sessions.issue(...)` (in-memory `SessionStore`, 12 h TTL) and the raw
   token is set as the **`ep_webmail_session`** cookie (httpOnly, sameSite=lax; `secure` from
   `NODE_ENV`/`SESSION_COOKIE_SECURE`). If `user.mustChangePassword`, redirect to
   `/change-password` (`wm:app/change-password/page.tsx` → `changePassword`,
   `wm:lib/actions.ts:40`, which also clears the flag and writes the new verifier).
4. Every subsequent page/action calls `getActor()` (`wm:lib/session.ts`) →
   `platform.sessions.verify(cookieToken)`; `platform.mailbox/owner/calendarId` are getters
   resolved per-request from that cookie. `logout` (`wm:lib/actions.ts:30`) revokes + clears.

The admin console mirrors this with its own cookie **`ep_admin_session`** and its own in-memory
`SessionStore` (`adm:lib/actions.ts:61` login, `:75` logout) — the two apps' sessions are
disjoint by construction. Note: the `(admin)` layout gate checks **authentication only**; RBAC
is enforced in the service layer via the actor argument, not per-route.

```mermaid
sequenceDiagram
  participant B as Browser
  participant P as /login page
  participant A as login() action
  participant C as FileCredentialStore (/data/credentials.json)
  participant S as SessionStore (in-memory)
  B->>P: GET /login
  B->>A: POST credentials
  A->>C: verify(email, password)  [mtime-aware read]
  C-->>A: scrypt verify ok
  A->>S: issue({userId, email, roles}) 12h
  A-->>B: Set-Cookie ep_webmail_session; redirect /mail (or /change-password)
  B->>P: GET /mail/* → getActor() → sessions.verify(token)
```

**Restart caveat:** sessions are in-memory — a webmail redeploy logs every user out (§data-stores 2.13).

## 2. Genesis (first-run bootstrap, admin console)

1. `GET /genesis` (`adm:app/genesis/…`) — only reachable while no super-admin exists.
2. Submit → `runGenesis` (`adm:lib/actions.ts:41-59`): validates password ≥ 8; calls
   `platform.identity.service.bootstrapGenesis({ email, displayName, phishingResistant2sv:
   factor==='on', recoveryContact })` — the domain's `assertCanBootstrap` is **one-shot**
   (`GenesisAlreadyCompletedError` permanently disables re-trigger) and requires a
   phishing-resistant factor + recovery contact.
3. Writes: the super-admin `User` → `/data/users.json`; then
   `platform.credentials.setPassword(admin.email, password)` → `/data/credentials.json`.
4. `issueSessionFor(admin.id, …)` (`adm:lib/actions.ts:30-38`) → `ep_admin_session` cookie →
   `redirect('/dashboard')`.

> ⚠ The phishing-resistant factor is a **self-attested checkbox** (`factor === 'on'`,
> `actions.ts:50`), not verified WebAuthn — a documented v1 shortcut.

```mermaid
sequenceDiagram
  participant B as Browser
  participant G as runGenesis() action
  participant I as IdentityService
  participant D as /data (users.json, credentials.json)
  B->>G: POST email/displayName/password/factor/recovery
  G->>I: bootstrapGenesis(...)  [one-shot guard]
  I->>D: save super_admin user
  G->>D: credentials.setPassword (scrypt)
  G-->>B: session cookie + redirect /dashboard (genesis self-disables)
```

## 3. Receive mail — MX ➜ inbox

1. **MX** points at the VPS; the `inbound` container (`deploy/compose/docker-compose.yml:163-178`)
   listens on **:25** — a real `smtp-server` + `mailparser` daemon
   (`services/inbound-security/src/adapters/.../smtp-ingest.ts`); the **envelope RCPT is
   authoritative** over the To header.
2. The daemon runs the 4-stage security pipeline (`services/inbound-security/src/…/pipeline.ts`,
   `runPipeline`): authStage (DMARC fail→quarantine, SPF-fail-no-DKIM→spam, none→banner) →
   spamStage (term/raw-IP-link/DKIM-fail scoring, threshold 5) → sandboxStage (malicious
   sha256→reject; dangerous extensions exe/scr/js/vbs/bat/cmd/jar→quarantine) → contentStage.
   Dispositions escalate `deliver<banner<spam<quarantine<reject`; only `{deliver, banner}` are
   DELIVERABLE. ✅ FIXED (2026-08-04): the daemon no longer hardcodes an all-pass auth verdict —
   it wires `createVerifierAuthenticate(new AuthVerifier(new NodeDns()))` (real SPF/DKIM/DMARC
   over live DNS from `@email-platform/auth-email`; 5 s budget; any failure degrades to
   all-`none` → banner, never a fabricated pass/fail), and quarantined mail is **forwarded to
   webmail for durable retention** instead of dying in daemon memory (see flow 17).
3. Deliverable envelopes are POSTed to **`POST /api/inbound`** on webmail
   (`WEBMAIL_INBOUND_URL`, `x-inbound-secret: INBOUND_SECRET`); quarantined envelopes go to
   the **same endpoint** with `disposition:'quarantine'` + reasons (flow 17).
4. `wm:app/api/inbound/route.ts` (force-dynamic): verifies the secret; decodes attachments
   with a **base64 round-trip check** and a **30 MB total cap** (shared
   `wm:lib/inbound-filing.ts` `decodeAttachments`, rejecting 400/413 — both paths); a
   quarantine payload is retained durably (flow 17) and filed into no mailbox; otherwise for
   each recipient that is an **ACTIVE provisioned user**, `fileInboundMessage` calls
   `mailboxFor(rcpt).service.receive(...)` — unknown recipients are **dropped and logged**
   ("mail destruction" is deliberate and silent to the sender; the route reports a
   `delivered` count). Webmail is the **sole mailbox writer**.
5. `MailboxService.receive` (`services/mailbox/src/application/mailbox-service.ts`): threads
   via `resolveThreadId` (References → normalized-subject **scoped to correspondent overlap** —
   the wrong-thread fix), persists attachment bytes to the blob store, applies `applyRules`
   (AND-conditions; skipInbox→Archive), forwards, vacation auto-reply; writes the
   `StoredMessage` into `/data/mailboxes/<safeName(email)>.json`.
6. **Render**: `GET /mail/[folder]` (`wm:app/mail/[folder]/page.tsx`, force-dynamic) re-reads
   the mailbox file per request — read-on-open marks read **before** summaries are computed;
   `?q=` triggers search; CID references are rewritten to `/api/attachments/...` URLs; bodies
   render through `SafeHtml` → `sanitizeEmailHtml` at view time. **No push, no poll** — new
   mail appears on navigation or the manual refresh button.

```mermaid
sequenceDiagram
  participant X as Remote MTA
  participant I as inbound container :25 (smtp-server)
  participant P as Security pipeline
  participant W as POST /api/inbound (webmail)
  participant M as MailboxService.receive
  participant F as /data/mailboxes/<user>.json
  participant U as GET /mail/[folder]
  X->>I: SMTP (RCPT = authoritative)
  I->>P: runPipeline(auth→spam→sandbox→content)
  alt disposition ∈ {deliver, banner}
    I->>W: POST envelope + base64 attachments (x-inbound-secret)
    W->>W: verify secret, 30MB cap, base64 round-trip
    W->>M: receive() per ACTIVE recipient (unknown → drop+log)
    M->>F: thread + rules + vacation → StoredMessage (atomic write)
  else quarantine
    I->>W: POST envelope + disposition:'quarantine' + reasons (same secret)
    W->>W: retain verbatim: content blob + durable entry (flow 17)
  else spam/reject
    I->>I: withhold (log line only; reject is final, never forwarded)
  end
  U->>F: next request re-reads file (manual refresh — no push)
```

## 4. Compose / send + undo-send

1. `MailShell` (`wm:components/mail-shell.tsx`) hosts `ComposeContext`; `c` opens the docked
   `ComposeWindow` (`wm:components/compose-window.tsx`), mounted once and re-keyed per open.
2. Send → server action `sendMail` (`wm:lib/mail-actions.ts:102`): sanitizes the rich body
   with `sanitizeEmailHtml`, persists uploaded attachments (with orphan cleanup on failure),
   then `platform.mailbox.sendComposed({to, cc, bcc, subject, body, attachments})`.
3. `MailboxService.sendComposed`: embeds inline images as CID parts, creates its own thread,
   hands to the outbound adapter (`SmtpRelayOutbound`, nodemailer → the `postfix` container
   on :587) with **per-domain DKIM** signing (key from `/data/domains.json`; refuses a
   cross-domain key), and files a Sent copy in the mailbox JSON.
4. **Undo** is an optimistic **recall, not a delayed send**: the success toast offers Undo for
   ~8 s → `undoReply(sentId)` (`wm:lib/mail-actions.ts:187`) deletes the Sent record —
   the service enforces owner + a 10-minute recall window (`UNDO_WINDOW_MS`). The SMTP hand-off
   has already happened; recall only affects the local copy.

```mermaid
sequenceDiagram
  participant C as ComposeWindow
  participant A as sendMail() action
  participant S as MailboxService.sendComposed
  participant O as SmtpRelayOutbound → postfix:587
  participant F as mailbox JSON (Sent)
  C->>A: FormData (to/cc/bcc/body/attachments)
  A->>A: sanitizeEmailHtml + persist attachments
  A->>S: sendComposed
  S->>O: DKIM-signed send (per-domain key)
  S->>F: file Sent copy
  A-->>C: {ok} → toast with Undo (~8s)
  C->>A: undoReply(sentId)  [optional]
  A->>F: delete Sent record (10-min recall window)
```

## 5. Reply / threading

1. Thread view: `wm:app/mail/thread/[id]/page.tsx` (+ inline reply components); reply submits
   `submitReply` (`wm:lib/mail-actions.ts:147`).
2. `MailboxService.reply` threads via the References chain (`messageIdHeader` +
   `references[]`); the same DKIM-signed outbound path as compose; the reply is filed into the
   **existing** thread.
3. Inbound replies land in the same thread through `resolveThreadId`'s References-first rule;
   the normalized-subject fallback is **scoped to correspondent overlap** (owner excluded) so
   two unrelated "Invoice" threads never merge — the historical wrong-thread bug's fix.
4. Forward quotes the original with the signature **after** the quote; `markThreadRead`/
   `starThread`/`archiveThread`/`trashThread`/`snoozeThread` (`wm:lib/mail-actions.ts:325-392`)
   are per-thread actions that revalidate the folder route.

## 6. Scheduled-send / outbox

The domain supports it end-to-end, and the release trigger is now wired (see step 4); the
composer still has no scheduled-send UI:

1. `MailboxService.send` → `queueForSend` (`services/mailbox/src/domain/compose.ts:44-67`)
   creates an `OutboxEntry` — state `scheduled` (explicit `scheduledAt`) or `undo_hold`
   (due = now + `DEFAULT_UNDO_WINDOW_SECONDS` = 15 s, `:41`); `canUndo`/`undoSend`
   (`compose.ts:69-74`, `mailbox-service.ts:507-512`) cancel it before `dueAt`.
2. **The recent cc/bcc fix**: `OutboxEntry` now carries `cc?`/`bcc?`
   (`compose.ts:28-31`, populated at `:58-59`), and `processOutbox`
   (`mailbox-service.ts:515-556`) forwards them to transport with the **same envelope contract
   as sendComposed** — Bcc stays envelope-only, kept off the stored To line (`:521-529`).
   Historically the entry dropped cc/bcc (and confidential flags), so a held/scheduled release
   silently under-delivered.
3. `processOutbox` releases due entries → `outbound.send(...)` → marks `released` → files a
   Sent copy.
4. **The release trigger (fixed in the current tree):** `processOutbox` historically had no
   production caller — queued entries were never released. The webmail **60-second background
   pump** (`wm:lib/platform.ts:327-333`, one unref'd interval memoized across HMR) now calls
   `mb.service.processOutbox()` for every loaded mailbox alongside `fireDueReminders`
   (flow 11). Scope note (from the in-code comment): `mailboxFor` is lazy, so the pump covers
   every mailbox this process has **loaded**; the map is never evicted, so a user's queued
   entry keeps releasing for the process lifetime once their mailbox has been touched — but an
   entry queued just before a restart waits until something loads that mailbox again. The
   composer still has **no scheduled-send UI** (undo is the recall model of flow 4), so today
   the outbox path is exercised by API/service callers rather than the composer.

## 7. External mail account — connect, read, send

**Connect (password/IMAP):** settings form → `addExternalAccount`
(`wm:lib/external-mail-actions.ts:42`) — rejects OAuth providers (those must use the button),
**verifies IMAP+SMTP login before persisting** (a failed login stores nothing), rejects
case-insensitive duplicates → `/data/external-mail/external-mail-accounts.json`.

**Connect (OAuth Google/Outlook):**
1. Button → `GET /api/mail/connect/[provider]` (`wm:app/api/mail/connect/[provider]/route.ts`):
   sets an anti-CSRF `state` cookie, builds the redirect URI from the configured external
   origin (**never** `request.url`), and sends the browser to the provider (Google forces
   `access_type=offline&prompt=consent` for a refresh token; Microsoft asks
   `IMAP.AccessAsUser.All SMTP.Send offline_access`). Dormant until
   `GOOGLE_MAIL_/OUTLOOK_MAIL_CLIENT_ID+SECRET` are set — buttons render disabled.
2. Callback → `GET /api/mail/connect/[provider]/callback/route.ts`: state-cookie check,
   `completeConnect` exchanges the code, derives the address from the id_token, **proves
   IMAP/SMTP with XOAUTH2 before persisting**, reconnect-in-place for an existing account,
   and surfaces the provider's own `error_description` on failure.

**Read:** `GET /mail/accounts/[id]` (`wm:app/mail/accounts/[id]/page.tsx`) — live IMAP per
request through the **warm connection pool** (keyed host:port:user *excluding* the token so a
refresh doesn't kill sessions; max 3/account, 4-min idle reaper), folder list + messages via
`Promise.all`, an SWR listing cache (fresh 20 s / stale 15 min background refresh) and an LRU
message cache; a broken external account never touches the primary mailbox; bodies re-sanitized
via `SafeHtml`. OAuth tokens are refreshed inside a 2-minute expiry margin; on failure the
account flips to `status=error` ("reconnect").

**Send:** the shared composer with `initial.external` set routes to `sendExternalMail`
(`wm:lib/external-mail-actions.ts:110`) → `sendFromAccount` (SMTP as the external identity,
XOAUTH2 or password) → invalidates that account's Sent cache.

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as /api/mail/connect/[provider](+callback)
  participant G as Google/Microsoft OAuth
  participant S as ExternalMailboxService
  participant J as external-mail-accounts.json
  participant I as Provider IMAP/SMTP
  B->>R: connect (state cookie set)
  R->>G: authorize (offline access)
  G->>R: callback?code&state
  R->>S: completeConnect(code)
  S->>I: prove IMAP+SMTP (XOAUTH2)
  S->>J: persist account (0600, tokens inside)
  B->>S: /mail/accounts/[id] → warm-pool IMAP reads (SWR cache)
  B->>S: sendExternalMail → SMTP as that identity
```

## 8. Chat send ➜ SSE fanout ➜ unread badge

1. Composer (`wm:app/mail/chats/composer/…`): Enter sends (Shift+Enter newline; the `/` and
   `@` menus own the keyboard while open). Submit calls `sendChatMessage`
   (`wm:app/mail/chats/actions.ts:162`).
2. The action: sender is **always** the server-resolved `platform.owner` (never
   client-supplied); attachments come only from **verified upload tokens** (flow 9);
   `prepareBody` — if `hasChatMarkdown(text)`, transform
   `sanitizeEmailHtml(chatMarkdownToHtml(text))` and store `format:'html'`, else plain text;
   mentions are parsed from the **plain text** (`@email`, `@channel`, `@here`); an optional
   calendar mention runs flow 12 first (its failure never fails the send).
3. `ChatService.sendMessage` (`services/chat/src/application/chat-service.ts`): authorizes the
   **sender** via `canSee` (isPublic OR isMember — the single authz invariant), persists to
   `/data/chat/chat-messages.json`, publishes a `message.created` envelope on the ONE
   in-process realtime hub (`InProcessChatRealtime`, wired once in `wm:lib/platform.ts:385-403`).
4. **SSE fanout**: every client holds one `EventSource` on `GET /api/chats/stream`
   (`wm:app/api/chats/stream/route.ts`; `use-chat-socket.ts`): 401 without a session, 25 s
   heartbeat, and the route **authorizes every envelope per-recipient** before writing it
   (presence only if a conversation is shared; `conversation.deleted` uses snapshotted
   members; typing is never echoed to the typer; `attachments[].storageKey` is stripped on the
   wire).
5. Client: `chats-view.tsx` owns the single subscription with **ref-stable handlers** (never
   re-subscribes); `onMessageCreated` reconciles the sender's optimistic row (the optimistic
   echo computes the *same* `sanitizeEmailHtml(chatMarkdownToHtml(...))` as the server so the
   diff is exact), triggers notification/huddle-ring side-effects, and calls
   `useUnread.onInbound`.
6. **Unread engine** (`wm:app/mail/chats/realtime/use-unread.ts`) — the revalidate-loop fix
   lives here:
   - `markRead` (server action `markReadAction`, `wm:app/mail/chats/actions.ts:897`,
     which revalidates the route) is read **through a ref** (`use-unread.ts:149-156`) —
     letting its per-render identity into effect deps turned one call into the
     mark-read → refresh → re-render → mark-read "Maximum update depth exceeded" loop.
   - `markActiveRead` has an **idempotence gate** (`:178-192`): the cursor is persisted only
     when something is actually tracked unread — the server already marks the active
     conversation read during render, so plain navigation makes **zero** server calls.
   - A message arriving in the **active** conversation still advances the server cursor
     (`:206-208`) so the cursor set at page load can't go stale and resurrect a badge.
   - Counters **re-sync to server truth** on every seed change (`:121-128`); live increments
     only bridge between refreshes. Muted conversations suppress unread but track mentions
     silently (`:210-220`); own messages never count (`:202`).

```mermaid
sequenceDiagram
  participant C as Composer
  participant A as sendChatMessage()
  participant S as ChatService
  participant J as chat-messages.json
  participant H as InProcessChatRealtime
  participant E as GET /api/chats/stream (SSE)
  participant V as chats-view + useUnread
  C->>A: text (+verified attachment tokens)
  A->>A: markdown→sanitizeEmailHtml, mentions from plain text
  A->>S: sendMessage (sender = platform.owner; canSee)
  S->>J: persist (atomic 0600)
  S->>H: publish message.created
  H->>E: fan out (per-recipient canSee, storageKey stripped)
  E->>V: SSE event
  V->>V: reconcile optimistic row; onInbound → unread/mention++
  V->>A: markReadAction only when tracked unread (ref + gate)
```

## 9. Chat attachment upload — the signed-token flow

1. On file pick, `use-attachment-uploads` POSTs the file to **`POST /api/chats/attachments`**
   (`wm:app/api/chats/attachments/route.ts`).
2. The route: `canSee` on the target conversation → **404** (not 403 — existence hiding);
   Content-Length pre-check (26 MB) **before** `formData()`; stores the bytes in the shared
   blob store (`/data/attachments`) under a **server-minted `att_` key**; returns an
   **HMAC-signed opaque token** binding (conversation, uploader, blob) — never the raw
   storage key. The confused-deputy fix: a client can no longer submit an arbitrary
   `storageKey` and exfiltrate someone else's blob.
3. The HMAC secret is **`CHAT_ATTACHMENT_TOKEN_SECRET`** and MUST be a stable env value
   (compose `docker-compose.yml:35-39`): Next.js bundles the upload route handler and the
   send server-action **separately**, so a module-level random default differs between
   bundles and every token fails verification — attachments then silently never send (the
   incident that produced the rule). Token mint/redeem live in `wm:lib/chat-upload-token.ts` +
   `wm:lib/chat-attachment-refs.ts` (crypto kept out of the client-safe
   `wm:lib/chat-attachments.ts`).
4. `sendChatMessage` redeems only `status=done` tokens (`buildAttachments`) — verifying the
   HMAC and re-deriving the storage key server-side — and persists attachment metadata on the
   message.
5. Download: `GET /api/chats/attachments/[messageId]/[attachmentId]` re-authorizes via
   `getMessageForViewer` (canSee-gated; missing and unauthorized are both 404), resolves the
   blob key **only from the stored message**, and serves with hardening (SVG/HTML forced to
   octet-stream download, PDF nav→download, CSP + nosniff + CORP).

## 10. Huddle — ticket ➜ WS ➜ P2P/SFU (+ TURN) ➜ system-message bridge

1. Click the headset → `mintHuddleTicket(conversationId)`
   (`wm:app/mail/chats/huddle/actions.ts:134`): `getActor()` + chat `canSee`, then signs
   `{userEmail, conversationId, exp≈120s}` with HMAC-SHA256 over `HUDDLE_TICKET_SECRET`
   (base64url; missing secret fails loud at call time). The reply also carries
   **`iceServers`**: STUN at `HUDDLE_STUN_HOST:3478` plus — when `TURN_SECRET` is set —
   **time-limited coturn TURN credentials over UDP and TCP**
   (`username=<expiry>:<email>`, `credential=base64(HMAC-SHA1(TURN_SECRET, username))` —
   coturn's REST scheme; TCP is the UDP-blocked-network fix). The TURN secret itself never
   reaches the browser.
2. Browser opens a WebSocket to the **huddle-sfu gateway** (`:4100`, proxied by Caddy at
   `/huddle/ws`; `services/huddle-sfu/src/gateway.ts`), presenting the ticket. The gateway
   verifies it (constant-time HMAC compare; ANY failure → close 4401 without a reason) and
   processes each connection on a **serial promise chain** (join completes before
   `getRouterRtpCapabilities` — the fixed "Huddle unavailable" race).
3. `HuddleService.startOrJoin` (via the gateway): `canSee` gate, idempotent join, capacity
   pre-check (2 DM / 16 channel) *before* the join with rollback on a raced FULL; huddle
   records persist under `HUDDLE_STORE_DIR=/data/huddle` (`gateway.ts:691-694`) — the gateway
   is the sole writer, and webmail now reads the same directory via `resolveHuddleStoreDir`
   (`wm:lib/huddle-store-dir.ts`; alignment being finalized — data-stores §6).
4. **Media**: `use-huddle` branches on conversation kind — **DM = P2P** (lower email
   initiates; offer/answer/ICE relayed verbatim by the gateway) vs **channel = SFU**
   (mediasoup: one Router per huddle, Opus+VP8, `MEDIASOUP_ANNOUNCED_IP` = VPS public IP —
   the #1 self-host bug — RTC ports 40000-40100 published on the host,
   compose `docker-compose.yml:202-231`). `use-sfu-transport` does correlated RPC (echoed id,
   15 s timeout) with **late-joiner catch-up** (producers buffered during join, drained at
   start — the one-way-media fix); consumers are created paused with real `rtpParameters`.
   Restrictive NATs fall back to the coturn relay (relay ports 49160-49200/udp,
   `docker-compose.yml:242-266`).
5. **System-message bridge**: huddle lifecycle lines ("🎧 Huddle started" / "Huddle ended
   (duration)") are posted by the gateway's `HttpChatBridge` →
   **`POST /api/huddle/system-message`** (`wm:app/api/huddle/system-message/route.ts`),
   gated by `x-huddle-bridge-secret` (constant-time compare) →
   **`ChatService.sendSystemMessage`** — the single deliberate `canSee` **bypass** (sender
   `'system'` is never a member), which is what lets huddles start in **DMs and private
   channels**; the message then fans out over the normal SSE stream, and `ringToHuddle`
   (`huddle/actions.ts:194`) rings channel-side DMs with a `?huddle=1` link.

```mermaid
sequenceDiagram
  participant B as Browser (use-huddle)
  participant W as mintHuddleTicket() (webmail)
  participant G as huddle-sfu gateway :4100 (WS)
  participant T as coturn (STUN/TURN 3478)
  participant S as HuddleService (+ /data/huddle)
  participant X as POST /api/huddle/system-message
  participant C as ChatService → SSE
  B->>W: mintHuddleTicket(conversationId)
  W-->>B: {ticket(HMAC,120s), iceServers: STUN + TURN(udp+tcp, derived creds)}
  B->>G: WS + ticket
  G->>G: verifyTicket (constant-time) / 4401
  G->>S: startOrJoin (canSee, capacity, idempotent)
  G->>X: HttpChatBridge "Huddle started" (x-huddle-bridge-secret)
  X->>C: sendSystemMessage (canSee BYPASS) → SSE fanout
  alt DM
    B->>G: offer/answer/ICE relay (P2P, ≤2)
  else Channel
    B->>G: mediasoup RPC (transports/produce/consume, catch-up)
  end
  B->>T: ICE → direct or TURN relay
```

## 11. Calendar — create / invite / RSVP / reminder pump

**Create/edit:** `GET /mail/calendar?week=` (`wm:app/mail/calendar/page.tsx`) server-computes
the Sun-Sat window via `occurrencesInRange` (RRULE expansion, EXDATE-aware, DST-stable) and
maps to ISO VMs (external overlay events come per-connection, read-only, id `ext:<conn>`;
tokens never enter the VM). Click-create/drag in `week-grid` → `event-editor` → `createEvent`
(`wm:app/mail/calendar/actions.ts:20`) / `updateEvent` (`:55`, with recurrence scope
`'single'`→EXDATE+override vs `'all'`→master seq+1) / `deleteEvent` (`:104`) →
`CalendarService` → `/data/calendar/calendar-events.json` → `revalidatePath`.

**Invite (iMIP):** `sendInvite` (`actions.ts:129`) serializes a VEVENT REQUEST; the
`MailboxImip` transport (`wm:lib/platform.ts:306`) sends it **as real email from the signed-in
user's mailbox** (attendee mailboxes receive an invite with an `event-invite-card`).

**RSVP:** the invite card in the recipient's inbox posts `respondToInvite`
(`wm:lib/calendar-invite-actions.ts:26`) → `CalendarService.respondToInvitation` — **upserts
by UID** (no duplicate events) with **case-insensitive attendee matching** (Google/Outlook
case `mailto:` differently), updating the attendee's partstat on the organizer's event.

**Reminder pump** (`wm:lib/platform.ts:318-333`): ONE `setInterval` per process (memoized on
`globalThis.__webmailShared`, unref'd) fires every **60 s**, doing two jobs:
`cal.service.fireDueReminders(['email'])` (due reminders delivered by
`ReminderEmailNotifier` as email into the organizer's inbox via `mailboxFor(to).receive()`,
no request context needed) and `processOutbox()` for every loaded mailbox (flow 6). Because
reminders are in-memory scheduling state over a durable events file, **future** reminders are
re-registered from persisted events once per boot, and reminders that became due during
downtime are **deliberately dropped** (`:334-341` — a late reminder is noise; re-adding risks
double-send).

```mermaid
sequenceDiagram
  participant U as CalendarView
  participant A as createEvent()/sendInvite()
  participant S as CalendarService
  participant J as calendar-events.json
  participant M as MailboxImip (as signed-in user)
  participant R as Background pump (60s, unref)
  participant N as ReminderEmailNotifier
  U->>A: save event (+reminderMinutes)
  A->>S: createEvent → putReminder (in-memory)
  S->>J: persist event
  A->>M: sendInvite → VEVENT email to attendees
  Note over M: attendee inbox → invite card → respondToInvite() upserts by UID
  R->>S: fireDueReminders(['email'])
  S->>N: due reminder
  N->>N: mailboxFor(organizer).receive(reminder email)
```

## 12. `/calendar` chat mention

1. In the chat composer, typing `/` at a line start opens the slash menu
   (`detectSlashToken`); the **calendar** command opens a month-grid + time picker
   (`wm:app/mail/chats/composer/calendar-mention…`), producing a browser-TZ-correct
   `CalendarMentionRef` (timed = 30-min default; all-day = local-midnight, DST-safe) shown as
   a chip — "Adds to calendar · email reminder".
2. On send, `sendChatMessage` (`wm:app/mail/chats/actions.ts:162`) handles the mention
   **server-side before the chat write**: it creates the calendar event via
   `platform.calendar` (organizer = sender) with a reminder, which the 60-s pump of flow 11
   will later deliver as a reminder **email**. Event-creation failure never fails the chat
   send — the message still posts.
3. The message body renders with the calendar chip; the event is immediately visible on
   `/mail/calendar` (same store, next server render).

## 13. Tasks board drag ➜ `updateItemAction`

1. `GET /mail/tasks/projects/[projectId]?view=board…`
   (`wm:app/mail/tasks/projects/[projectId]/page.tsx`) — the server maps domain →
   serializable VMs via `work-vm.ts` (`loadProjectContext`); **all view state lives in the
   URL** (`parseViewConfig`/`viewConfigParams`). Client components import ONLY the pure
   `work-lib.ts` (never server-only modules — the node-in-browser build-break rule).
2. `board-view.tsx` implements HTML5 drag-and-drop; dropping a card into another bucket
   computes `bucketPatch` (e.g. `{ stateId }`, or `{ priority }`/`{ assigneeIds }` for other
   groupings) and calls **`updateItemAction(itemId, patch)`**
   (`wm:app/mail/tasks/work-actions.ts:93`).
3. `WorkService.updateItem` (`services/tasks/src/application/work-service.ts`): validates
   every cross-aggregate reference (`assertItemRefs` — state/labels/cycle/modules/parent must
   all belong to the item's project; explicit `null` = detach vs `undefined` = unchanged),
   handles the completion transition (`completedAt` set/preserved/cleared), appends a
   `WorkActivity` row with **display values resolved at write time**.
4. Writes land in `/data/tasks/work/items.json` (+ `activity.json`); the action revalidates
   the project route; `TriggerChip`'s `forwardRef` + `stopPropagation` keeps chip clicks from
   bubbling into the row-peek open.

```mermaid
sequenceDiagram
  participant B as board-view (HTML5 DnD)
  participant A as updateItemAction()
  participant S as WorkService.updateItem
  participant J as /data/tasks/work/items.json (+activity.json)
  B->>B: drop card → bucketPatch {stateId | priority | assignees}
  B->>A: updateItemAction(itemId, patch)
  A->>S: update (actor = owner)
  S->>S: assertItemRefs (same-project), completion transition
  S->>J: persist item + append activity (display values frozen)
  A-->>B: revalidatePath → fresh VMs
```

## 14. Documents — author ➜ e-stamp ➜ send-for-signature ➜ public sign ➜ seal

The suite is two services bridged in the app layer (they never import each other):
**doc-authoring** (block editor → PDF) and **documents** (control + e-sign), with
**e-stamping** contributing a stamp snapshot.

1. **Author**: `/mail/documents` → `createBlankDocument` / `createDocumentFromTemplate`
   (`wm:app/mail/documents/authoring-actions.ts:33,45`; templates are `structuredClone`d) →
   editor at `/mail/documents/editor/[id]`
   (`wm:app/mail/documents/editor/[id]/page.tsx`, `document-editor.tsx`): block model
   (heading/text/image/table/divider/page-break/**field**/section), merge variables
   (`{name}` → bound value → sample → `[name]`), 700-ms debounced autosave via
   `saveDocument` (`authoring-actions.ts:66`) — **suspended while sending**. Trust boundary:
   `saveDocument` runs the `clientContentPatch` whitelist (`wm:lib/patch-whitelist.ts`) which
   **strips a smuggled stamp** from client patches (forged e-stamp defense; the server-side
   `estamp-snapshot.ts` is the only stamp writer). Store: `/data/doc-authoring/…`.
2. **E-stamp (optional)**: the estamp dialog posts to
   `POST /api/documents/authoring/estamp` (`wm:app/api/documents/authoring/estamp/route.ts`) —
   either *acquire* (`EStampingService.acquireStamp`, value auto-suggested by
   `calculateStampDuty`, always overridable) via the gateway (`gatewayFromEnv`: **real HTTP
   provider only when `ESTAMP_API_URL`+`ESTAMP_CLIENT_ID`+`ESTAMP_CLIENT_SECRET` are set,
   else the simulated issuer** with `SIM_` ids and the red "NOT A LEGALLY VALID STAMP" badge)
   or *upload* an already-stamped PDF (`%PDF-` magic, <10 MB). Result: a `StampRecord` in
   `/data/e-stamping/stamps.json` and a denormalized `DocumentStampInfo` snapshot on the
   authored document.
3. **Send for signature**: `POST /api/documents/authoring/[id]/send` (a **Node route
   handler**, not an action — the PDF renderer needs the full runtime;
   `wm:app/api/documents/authoring/[id]/send/route.ts`) → `wm:lib/authoring-bridge.ts`:
   renders the block document with **pdf-lib** (`PdfLibRenderer` — react-pdf breaks Next's
   vendored React), prepending the generated stamp-certificate page as page 1 (or the
   uploaded stamped paper via `prependPdf`); then hands the bytes to the documents service:
   `createSignatureRequest` (also reachable directly on uploaded docs via
   `wm:app/mail/documents/actions.ts:125`).
4. **Envelope**: `DocumentService.createSignatureRequest` sniffs `%PDF-` magic + full-parse
   `assertReadable` **before** creating anything (a corrupt PDF can't strand an envelope);
   `createSigners` mints **one capability token per signer** — sequential: first `pending`,
   rest `waiting`; `linkBase` must be a bare http(s) origin (email-HTML injection guard).
   Invite emails go out **as the requesting user** through their own mailbox
   (`documentsNotifier`, `wm:lib/platform.ts:423-431`). Store:
   `/data/documents/signature-requests.json`.
5. **Public sign**: the signer (no session) opens `GET /sign/<token>`
   (`wm:app/sign/[token]/page.tsx`; the token IS the credential — regex-gated 20-128 chars)
   and the PDF via `GET /api/sign/[token]/document`. Submit →
   `POST /api/sign/[token]` (512 KB cap): `signByToken` validates the PNG signature image
   (<200 KB) **before** taking the envelope lock and **persists the signature before
   finalizing** (a seal failure never loses a captured signature); then advances the next
   signer's token to `pending`.
6. **Seal**: when the last signer completes, finalize stamps signature images into the PDF
   (`PdfLibStamper`, WinAnsi-safe text mapping) and seals: `FileRsaSealer` signs the final
   PDF's sha256 with the platform key (`/data/documents/seal-key.json` — a credential,
   data-stores §2.9). The **commit point is the envelope save**; everything after is
   best-effort — `finalizeError` keeps the envelope recoverable via `retrySeal`
   (`wm:app/mail/documents/actions.ts:154`), with cancel as the escape hatch. The sealed
   version lands in `documents.json` + `blobs/`, downloadable at
   `GET /api/documents/[id]/signed/[requestId]`; every step is audit-logged (`audit.json`).

```mermaid
sequenceDiagram
  participant E as Block editor (autosave 700ms)
  participant ES as /api/documents/authoring/estamp
  participant SE as /api/documents/authoring/[id]/send
  participant BR as authoring-bridge (pdf-lib render)
  participant DS as DocumentService (envelopes)
  participant MX as invite email (as requester)
  participant SG as /sign/<token> (PUBLIC)
  participant SL as FileRsaSealer (seal-key.json)
  E->>E: saveDocument (clientContentPatch strips smuggled stamp)
  E->>ES: acquire (gateway|simulated) or upload stamped PDF
  ES-->>E: DocumentStampInfo snapshot (server-written only)
  E->>SE: send for signature (Node route)
  SE->>BR: render blocks → PDF (+stamp page 1 / prepend paper)
  BR->>DS: createSignatureRequest (%PDF- + assertReadable FIRST)
  DS->>MX: token link per signer (sequential; linkBase = bare origin)
  SG->>DS: signByToken (PNG <200KB; signature persisted BEFORE finalize)
  DS->>SL: finalize → stamp images → RSA-SHA256 seal over sha256(PDF)
  DS->>DS: COMMIT = requests.save; finalizeError → retrySeal/cancel
```

## 15. Admin — domain verification (start ➜ DNS table ➜ grading ➜ auto-recheck)

1. `/domains` (`adm:app/(admin)/domains/page.tsx`) — add a domain →
   `startDomainVerification` (`adm:lib/actions.ts:189`):
   `IdentityService.startDomainVerification` is **idempotent** (re-running keeps the same
   verify token + DKIM keypair + org — security-critical, and the reason the store is
   fail-loud); generates the per-domain 2048-bit DKIM keypair; persists the
   `DomainRegistration` to `/data/domains.json`.
2. The page renders the **DNS records table** (`dns-records-table.tsx` ←
   `requiredDnsRecords`, `services/identity-directory/src/domain/dns-records.ts`): the
   verification TXT, MX, SPF, DKIM (`grovia._domainkey`), DMARC — with copy buttons and a
   detected-provider badge (12-provider NS vote table + Domain Connect overlay via
   `Promise.allSettled`).
3. **Check** → `checkDomain` (`adm:lib/actions.ts:220`) → `checkDnsRecords` with the live
   `NodeDnsVerifier`, which queries the domain's **authoritative nameservers** (avoids TTL
   staleness). Grading is stricter than mere presence: `gradeSpf` flags >1 SPF record
   (permerror), `gradeDkim` byte-compares the published `p=`, `gradeDmarc` must be **our**
   record (policy + rua match), and `gradeMx` detects **conflicts** — a foreign
   (e.g. leftover GoDaddy priority-0) MX coexisting with ours is flagged rather than
   silently green (the oxiumenergy.com incident fix). Ownership flips
   `status→verified` when the verification TXT grades verified.
4. **Auto-recheck** (`adm:app/(admin)/domains/auto-recheck.tsx`): while a domain is
   unverified, a client `setInterval` re-runs the server check **every 30 s**
   (`POLL_INTERVAL_MS = 30_000`, `:6`) up to **30 minutes** (`MAX_POLLS`, `:8`), surfacing
   "Checking DNS every 30s while your records propagate…" — after that, a human, not a poll.
5. Once verified, webmail's outbound signs with the domain's DKIM key (read from the same
   `domains.json` — cross-process coupling, data-stores §4), and `moveDomain`
   (`adm:lib/actions.ts:297`) can re-home it between organisations.

```mermaid
sequenceDiagram
  participant A as Admin /domains
  participant S as startDomainVerification()
  participant I as IdentityService (idempotent)
  participant D as /data/domains.json
  participant R as AutoRecheck (30s × 30min)
  participant N as NodeDnsVerifier (authoritative NS)
  A->>S: add domain
  S->>I: start (same token+DKIM on re-run)
  I->>D: DomainRegistration {token, dkim keypair}
  A-->>A: DNS records table (TXT/MX/SPF/DKIM/DMARC + provider badge)
  loop every 30s until verified (max 60 polls)
    R->>N: checkDnsRecords
    N-->>R: grades (MX conflict / SPF dup / DKIM byte-compare / DMARC ours?)
  end
  N->>D: status → verified
  Note over D: webmail reads the DKIM private key for outbound signing
```

## 16. Admin — create user ➜ welcome mail

1. `/users` → `createUser` (`adm:lib/actions.ts:80-135`): validates local-part (no `@`/spaces)
   + a **verified domain**; password either typed or generated
   (`generateTempPassword` `Mb<token>9!`, `:25-28`); calls
   `platform.identity.service.createUser(actor, …)` (RBAC via the actor arg) →
   `/data/users.json` with `mustChangePassword: true`; then
   `platform.credentials.setPassword` → `/data/credentials.json`.
2. **Welcome mail** — `deliverWelcomeMail` (`adm:lib/welcome-mail.ts:19-60`): renders the
   organisation's welcome template (`renderWelcomeEmail`; org resolved by the new address's
   domain; body HTML-escaped) and — because **webmail is the sole mailbox writer** — delivers
   it by POSTing webmail's **`/api/inbound`** with `x-inbound-secret`, from the display-only
   sender `welcome@<domain>`, with a **5 s abort timeout** so a wedged webmail can't hold the
   action hostage (`:41-43`). Env is read **per call**, never at module scope (the
   route/action bundle-split lesson, `:16-18`). Best-effort tri-state: `sent` / `skipped`
   (org disabled it, or no secret configured) / `failed` — and a `delivered: 0` reply is
   treated as `failed` (`:55-58`) because the inbound route silently drops not-yet-active
   recipients.
3. The action returns the temp password as a **separate field** (rendered as a copyable
   `PasswordChip` — never embedded in the message string), appending a note when the welcome
   mail failed; `revalidatePath('/users')`.
4. The new user logs into webmail immediately (flow 1, mtime-reload) and is forced through
   `/change-password`.

```mermaid
sequenceDiagram
  participant A as Admin /users form
  participant C as createUser() action
  participant I as IdentityService
  participant D as /data users.json + credentials.json
  participant W as deliverWelcomeMail()
  participant IN as webmail POST /api/inbound
  A->>C: localPart, domain, role, password|generate
  C->>I: createUser (actor RBAC) → mustChangePassword
  I->>D: save user
  C->>D: setPassword (scrypt verifier)
  C->>W: best-effort welcome
  W->>IN: POST from welcome@<domain> (x-inbound-secret, 5s timeout)
  IN-->>W: {delivered} (0 ⇒ failed)
  C-->>A: {ok, password} → PasswordChip (+ "welcome failed" note if so)
```

## 17. Quarantine — release / deny

✅ FIXED (2026-08-04): the three defects previously documented here — two disconnected
in-memory stores, no content retention (release could never re-deliver), and the daemon's
empty roster — are closed by making **webmail the owner of one durable quarantine** and
turning the admin console into its HTTP client.

**The end-to-end chain:**
1. **Hold + forward** — the MX daemon's pipeline decides `quarantine` (real auth verdicts now
   feed it, flow 3); `ingestRaw`'s `forwardQuarantined` POSTs the **full deliverable envelope**
   (content + base64 attachments) plus the pipeline's `stage:reason` list to webmail
   `/api/inbound` with `disposition:'quarantine'` (same `x-inbound-secret` channel). Rejects
   are final and never forwarded.
2. **Retain durably** — `wm:app/api/inbound/route.ts` validates attachments (same 400/413 gates
   as live delivery), stores the envelope **verbatim** as a blob under
   `/data/quarantine/content`, and records a `pending_review` entry
   (`recordQuarantine`: from/to/subject/`contentRef`) in the durable `FileInboundStore` at
   `/data/quarantine` (data-stores §2.14). Restart-safe.
3. **Review over HTTP** — `/quarantine` (`adm:app/(admin)/quarantine/page.tsx`) lists via
   `listQuarantineEntries()` (`adm:lib/quarantine-client.ts`) → webmail's secret-gated
   **`GET /api/quarantine`** (base from `WEBMAIL_INTERNAL_URL` or derived from
   `WEBMAIL_INBOUND_URL`; local in-process demo store only as unconfigured fallback).
4. **Release re-delivers** — `releaseQuarantine(id)` (`adm:lib/security-actions.ts`) →
   `reviewQuarantineEntry('release', id, actor.email, note)` → webmail
   **`POST /api/quarantine`**: the roster (live-directory ACTIVE
   `super_admin`/`delegated_admin` emails via `rosterProvider`) authorizes; domain
   `release()` transitions the entry; the retained blob is decoded and re-filed through the
   **shared** `wm:lib/inbound-filing.ts` (`fileInboundMessage` — the exact path live delivery
   uses). The UI announces the real outcome ("delivered to N recipient(s)"). A failed
   re-delivery **reverts the entry to pending** (502, visible error, retryable). Deny marks
   the entry without delivering. Legacy metadata-only entries release as state-only.
5. **Expiry** — webmail's 60 s pump purges entries older than `QUARANTINE_DAYS` (default 30)
   and deletes their content blobs.
6. **Reviewer roster (earlier fix, still current):** the actions historically passed
   `actor.userId` (a UUID) against a static email roster (`['admin@acme.com']`), so every
   click threw `PermissionDeniedError`. `InboundDeps` gained an optional **`rosterProvider`**
   consulted instead of the static roster; the operational one now lives in **webmail's**
   composition (the store owner) and the actions pass `actor.email`. Any active admin can
   release/deny, and the roster tracks provisioning changes with no rebuild.

```mermaid
sequenceDiagram
  participant I as inbound daemon (MX)
  participant W as webmail /api/inbound
  participant S as /data/quarantine (durable store + content blobs)
  participant Q as /quarantine page (admin console)
  participant R as webmail /api/quarantine
  I->>W: POST envelope + disposition:'quarantine' + reasons (x-inbound-secret)
  W->>S: blob put (verbatim envelope) + recordQuarantine(from/to/subject/contentRef)
  Q->>R: GET list (quarantine-client, same secret)
  Q->>R: POST release (id, reviewer = actor.email)
  R->>R: rosterProvider() → active admin emails; assertReviewer ✓
  R->>S: read contentRef blob
  R->>R: fileInboundMessage() — same in-process filing path as live delivery
  alt re-delivery fails
    R->>S: revert entry → pending (retryable)
  end
  Note over S: 60 s pump purges entries older than QUARANTINE_DAYS (30)<br/>and deletes their blobs
```

---

## Cross-flow invariants worth remembering

- **`getActor()` everywhere, no middleware**: each page/route/action re-verifies the session
  cookie; actions additionally treat the server-resolved owner as the only identity (chat
  sender, task actor, mail owner are never client-supplied).
- **Sanitize at every boundary**: mail bodies at render; chat markdown at action time AND
  re-sanitized at render; admin org templates via `sanitizeEmailHtml`; editor offers only
  sanitizer-safe formatting (packages.md §9.5).
- **Single-writer files, POST-to-write across processes**: anything that must mutate a mailbox
  goes through webmail's `/api/inbound` (inbound daemon, admin welcome mail); anything that
  must post chat goes through webmail's chat service (huddle gateway's bridge route).
- **Secrets are env, never module scope**: `INBOUND_SECRET`, `CHAT_ATTACHMENT_TOKEN_SECRET`,
  `HUDDLE_TICKET_SECRET`, `HUDDLE_CHAT_BRIDGE_SECRET`, `TURN_SECRET` — the Next.js
  route-vs-action bundle split makes module-level singletons diverge silently.
- **Revalidate-loop antidote**: long-lived client handlers read changing values through refs
  (`use-unread.ts:149-156` is the canonical example); server actions that revalidate must
  never enter effect dependency arrays by identity.
- **Recently fixed (current tree)**: outbox release via the 60-s pump (flow 6); quarantine
  reviewer roster via `rosterProvider` + `actor.email` (flow 17); tasks/calendar `RandomIds`
  over durable repos and `FileMailboxRepo` fail-loud (data-stores §3/§6); ✅ 2026-08-04:
  real daemon SPF/DKIM/DMARC via `createVerifierAuthenticate(AuthVerifier(NodeDns))` with
  degrade-to-none posture (flow 3), and the durable webmail-owned quarantine with content
  retention, HTTP review, release-re-delivers (+ revert-on-failure), and `QUARANTINE_DAYS`
  expiry (flow 17, data-stores §2.14).
- **Known open gaps (verified)**: huddle store dir alignment being finalized (flow 10);
  calendar Day/Month views "Coming soon"; `sendInvite`'s .ics captured by the iMIP port in
  demo composition; BEC engine evaluated but not wired into `runPipeline`; the daemon's own
  disposition log / journal / audit capture remain in-memory (inbound-security §8 #5).
