# shared-mailbox — Deep Dive

> Shared/team mailboxes with role-based membership, an assignment + workflow-state pipeline, internal notes with @mentions, live presence/collision detection, round-robin auto-assignment, and SLA breach computation. Capability **CAP-SMB** (spec §4.4); acceptance criteria **SYS-SMB-001…007**; architecture rules SYS-ARCH-002/003, SYS-ENG-001/002.

Package: `@email-platform/shared-mailbox` — `services/shared-mailbox/`. Pure hexagonal service; **all adapters are in-memory** (durability, if ever needed, is a composition-root concern). Consumed by the webmail app as `platform.shared` (`apps/webmail/lib/platform.ts:298`, `:478`).

---

## 1. Source map — every file

```
services/shared-mailbox/
├── src/
│   ├── domain/
│   │   ├── shared-mailbox.ts    (32 lines)  membership + ACL
│   │   ├── conversation.ts      (39 lines)  workflow states, notes, @mentions
│   │   ├── presence.ts          (32 lines)  presence entries + collision detection
│   │   └── sla.ts               (46 lines)  round-robin assignee pick + SLA math
│   ├── application/
│   │   └── shared-mailbox-service.ts (210 lines)  the use-case orchestrator
│   ├── ports/outbound/ports.ts  (26 lines)  SmbRepo, RealtimePort, Clock, IdGenerator
│   ├── adapters/outbound/in-memory.ts (74 lines)  InMemorySmbRepo, InProcessRealtime, SystemClock, SequentialIds
│   └── index.ts                 (36 lines)  barrel + createSharedMailbox() factory
└── tests/unit/shared-mailbox.test.ts (95 lines)
```

### `src/domain/shared-mailbox.ts` — membership & ACL (SYS-SMB-001/002)

| Lines | What |
| --- | --- |
| 1–2 | Doc comment; `SmbRole = 'viewer' \| 'agent' \| 'manager'`. |
| 4–14 | `Member { userId, role }`; `SharedMailbox { id, name, address, members: Member[] }`. |
| 16–17 | `SmbPermission` union: `'smb.view' \| 'smb.reply' \| 'smb.assign' \| 'smb.note' \| 'smb.manage_members' \| 'smb.close'`. |
| 19–23 | `ROLE_PERMS`: viewer → `[view]`; agent → `[view, reply, assign, note, close]`; manager → all six. **Only manager has `smb.manage_members`.** |
| 25–27 | `memberRole(mb, userId)` — linear scan of `mb.members`, `null` for non-members. |
| 29–32 | `can(mb, userId, perm)` — role lookup then `ROLE_PERMS[role].includes(perm)`; non-members always `false`. |

### `src/domain/conversation.ts` — workflow, notes, mentions (SYS-SMB-003/004)

| Lines | What |
| --- | --- |
| 2 | `WorkflowState = 'open' \| 'assigned' \| 'pending' \| 'closed'`. |
| 4–10 | `InternalNote { id, authorId, body, mentions: string[], at }`. |
| 12–22 | `SharedConversation { id, sharedMailboxId, subject, state, assigneeUserId: string \| null, notes, createdAt, firstResponseAt?, closedAt? }`. All timestamps are ISO strings. |
| 24–29 | `VALID_TRANSITIONS` table (see §2 below). `closed` can only go back to `open`. |
| 31–33 | `canTransition(from, to)` — table lookup. |
| 35–39 | `parseMentions(body)` — regex `/@([\w.+-]+(?:@[\w.-]+)?)/g` (handles both `@alice` and `@bob@acme.com`), strips the leading `@`, dedupes via `Set`, preserves first-seen order. |

### `src/domain/presence.ts` — presence & collision (SYS-SMB-005)

| Lines | What |
| --- | --- |
| 2 | `Activity = 'viewing' \| 'replying'`. |
| 4–9 | `PresenceEntry { conversationId, userId, activity, at }` — `at` is an ISO timestamp but **nothing ever expires an entry by age** (see §8). |
| 12–25 | `detectCollisions(entries)` — groups entries by `conversationId` (13–18), then keeps any conversation where the set of **distinct userIds > 1** (19–24). Returns `Map<conversationId, PresenceEntry[]>`. Same user viewing *and* replying is not a collision. |
| 27–32 | `isReplyingCollision(entries, conversationId)` — filters to `activity === 'replying'` on that conversation and checks distinct users > 1 (replying outranks viewing per the line-11 doc comment). |

### `src/domain/sla.ts` — auto-assignment & SLA (SYS-SMB-006/007)

| Lines | What |
| --- | --- |
| 7–13 | `pickAssignee(members, load)` — eligible = role `agent` or `manager` (line 8; viewers are never assignees); `null` when none. Maps each to `{ userId, count: load.get(userId) ?? 0 }`, sorts by count ascending with **`localeCompare(userId)` as the deterministic tiebreak** (line 12), returns the first. Zero-load members implicitly count 0. |
| 15–25 | `SlaPolicy { firstResponseMinutes, resolutionMinutes }`; `SlaStatus { firstResponseDueAt, resolutionDueAt, firstResponseBreached, resolutionBreached }`. |
| 27–46 | `computeSla(convo, policy, now)` — due instants = `createdAt + minutes * 60_000` (29–30). First-response breach: if `firstResponseAt` exists, compare it against the due time (33–34); otherwise breached when `now > due` **and the conversation isn't closed** (35). Resolution breach mirrors that with `closedAt` (36–38). Returns ISO strings for both due-at fields (40–45). |

### `src/application/shared-mailbox-service.ts` — `SharedMailboxService`

| Lines | What |
| --- | --- |
| 13–21 | `SmbDeps { repo, realtime, clock, ids }`; the class holds them readonly. |
| 23–27 | `load(id)` — repo `getMailbox` or `NotFoundError('Shared mailbox not found')`. |
| 29–38 | `create(name, address, owner)` — id `ids.next('smb')`; the creator becomes the sole member with role **manager** (line 34). |
| 40–47 | `addMember(actor, mailboxId, userId, role)` — requires `smb.manage_members` (42–44, `PermissionDeniedError`). Line 45 **replaces** any existing membership for that userId immutably (`filter` + append), so re-adding is a role change, not a duplicate. |
| 49–55 | `listConversations` / `getMailbox` passthroughs. |
| 57–70 | `openConversation(mailboxId, subject)` — validates the mailbox exists (58), builds a conversation with `state: 'open'`, `assigneeUserId: null`, empty notes, `createdAt` from the clock. **No permission check** — opening is unguarded (conversations arrive from inbound mail in a real deployment). |
| 72–76 | `loadConvo(id)` — repo lookup or `NotFoundError('Conversation not found')`. |
| 78–105 | `assign(actor, conversationId, assigneeUserId)` — requires `smb.assign` (85). State is **forced**: `assigned` when an assignee is set, `open` when un-assigning with `null` (line 90) — it deliberately bypasses `canTransition`. Publishes `smb.assignment.changed` (93–103) with payload `{ conversationId, sharedMailboxId, assigneeUserId, actorUserId, at }` and idempotency key `` `assign:${conversationId}:${clock ms}` `` (102) — key embeds the clock instant, so it is only idempotent within a single millisecond (see §8). |
| 107–120 | `autoAssign(actor, conversationId)` — builds a load map over **all** of the mailbox's conversations counting those with an assignee and `state !== 'closed'` (110–116), `pickAssignee` over the members (117), `ConflictError('No eligible assignee')` when null (118), then delegates to `assign` (119) — inheriting its permission check and event. |
| 122–142 | `transition(actor, conversationId, to)` — closing requires `smb.close` (129–131; **other transitions have no permission gate**); illegal moves raise `ConflictError('Illegal transition <from> -> <to>')` (132–134); `closedAt` stamped only on `to === 'closed'` (138). |
| 144–165 | `addNote(actor, conversationId, body)` — requires `smb.note` (147). Appends an `InternalNote` with `ids.next('note')`, `mentions: parseMentions(body)` (157), and sets `firstResponseAt` **only if not already set** (161) — the first internal note counts as first response for SLA purposes. |
| 167–196 | `startActivity(userId, conversationId, activity)` — upserts a `PresenceEntry` (173–178), runs `detectCollisions` over **all** presence (179–181); when this conversation collided, publishes `smb.collision.detected` (183–194, key `` `collision:${conv}:${user}:${ms}` ``) and returns `true`. Return value = "you are colliding right now". |
| 198–200 | `stopActivity(userId, conversationId)` — `clearPresence`; the **only** way an entry is ever removed. |
| 202–204 | `replyingCollision(conversationId)` — thin wrapper over `isReplyingCollision`. |
| 206–209 | `sla(conversationId, policy)` — `computeSla` at `clock.now()`. |

### `src/ports/outbound/ports.ts`

| Lines | What |
| --- | --- |
| 5–10 | `Clock { now(): Date }`, `IdGenerator { next(prefix?): string }`. |
| 12–21 | `SmbRepo` — `saveMailbox/getMailbox/saveConversation/getConversation/conversations(sharedMailboxId)` plus presence: `presence()` (all entries), `setPresence(entry)`, `clearPresence(conversationId, userId)`. |
| 23–26 | `RealtimePort.publish(type, payload, idempotencyKey)` — doc comment: "NATS WebSocket in prod; in-process hub in dev." |

### `src/adapters/outbound/in-memory.ts`

| Lines | What |
| --- | --- |
| 6–42 | `InMemorySmbRepo` — two `Map`s plus a `PresenceEntry[]`. Every save/get goes through **`structuredClone`** (12, 16, 19, 23) so callers can never mutate stored state by reference. `conversations()` filters by `sharedMailboxId` (25–27). `setPresence` is an upsert: removes the (conversation,user) pair then pushes (31–36). `clearPresence` filters it out (37–41). |
| 44–59 | `PublishedRealtime { type, payload, idempotencyKey }`; `InProcessRealtime` records events in `published[]` and **dedupes by idempotency key** via a `seen` Set (54–58) — a replayed key is silently dropped. |
| 61–65 | `SystemClock` — `new Date()`. |
| 67–74 | `SequentialIds` — per-prefix counters producing `smb-1`, `conv-2`, `note-1`… Safe **only because nothing here persists**; the external-mailbox service deliberately uses UUIDs instead (`services/external-mailbox/src/adapters/outbound/system.ts:10-13`). |

### `src/index.ts`

| Lines | What |
| --- | --- |
| 1–12 | Barrel re-exports: all domain modules, the service, port types, and the four in-memory adapters. |
| 22–36 | `createSharedMailbox(overrides?)` — wires `InMemorySmbRepo` + `InProcessRealtime` + `SystemClock` + `SequentialIds`, honouring per-dep overrides; returns `{ service, repo, realtime }` (repo and realtime handed back so tests/seeds can inspect them). |

---

## 2. Domain model

### `SmbRole` → permissions (`ROLE_PERMS`, shared-mailbox.ts:19-23)

| Permission | viewer | agent | manager |
| --- | :-: | :-: | :-: |
| `smb.view` | ✅ | ✅ | ✅ |
| `smb.reply` | — | ✅ | ✅ |
| `smb.assign` | — | ✅ | ✅ |
| `smb.note` | — | ✅ | ✅ |
| `smb.close` | — | ✅ | ✅ |
| `smb.manage_members` | — | — | ✅ |

Invariants: non-members can do nothing (`can` returns false, shared-mailbox.ts:29-32); the mailbox creator is always a manager (service:34); one membership per user (service:45 replaces on re-add).

### `WorkflowState` transitions (`VALID_TRANSITIONS`, conversation.ts:24-29)

| From \ To | open | assigned | pending | closed |
| --- | :-: | :-: | :-: | :-: |
| **open** | — | ✅ | ✅ | ✅ |
| **assigned** | ✅ | — | ✅ | ✅ |
| **pending** | ✅ | ✅ | — | ✅ |
| **closed** | ✅ | — | — | — |

Invariants: `closed → open` is the **only** exit from closed (reopen); `transition()` enforces the table (service:132-134) but `assign()` bypasses it, forcing `assigned`/`open` (service:90); `closedAt` set only on close (service:138); closing gated on `smb.close` (service:129-131).

### `SharedConversation` (conversation.ts:12-22)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | `conv-N` from SequentialIds |
| `sharedMailboxId` | string | parent mailbox |
| `subject` | string | — |
| `state` | WorkflowState | starts `open` (service:63) |
| `assigneeUserId` | string \| null | null = unassigned |
| `notes` | InternalNote[] | append-only via `addNote` |
| `createdAt` | string (ISO) | SLA anchor |
| `firstResponseAt?` | string | set once, by first note (service:161) |
| `closedAt?` | string | set on close (service:138) |

### `PresenceEntry` (presence.ts:4-9)

| Field | Type | Notes |
| --- | --- | --- |
| `conversationId` | string | grouping key for collisions |
| `userId` | string | distinct-user count drives collision |
| `activity` | `'viewing' \| 'replying'` | replying outranks viewing |
| `at` | string (ISO) | recorded but **never used for expiry** |

Invariants: one entry per (conversation, user) — `setPresence` upserts (in-memory.ts:31-36); collision = >1 distinct user on a conversation (presence.ts:20-23); replying-collision = >1 distinct user *replying* (presence.ts:27-32).

### SLA (`SlaPolicy`/`SlaStatus`, sla.ts:15-25)

Due = `createdAt + minutes`; a breach is judged against the actual `firstResponseAt`/`closedAt` when present, else against `now` while the conversation is not closed (sla.ts:33-38). A conversation closed before any note leaves `firstResponseBreached` frozen at whatever `now` said — closing suppresses further breach accrual.

---

## 3. Application logic

- **Assignment** (`assign`, service:78-105): permission-gated (`smb.assign`), state forced (assignee ⇒ `assigned`, null ⇒ `open`), one `smb.assignment.changed` realtime event per call.
- **Auto-assign** (`autoAssign`, service:107-120): load = count of open-ish (`state !== 'closed'`) conversations per current assignee across the whole mailbox; `pickAssignee` chooses lowest load with lexicographic tiebreak — effectively round-robin as loads equalize (verified by the "auto-assigns by lowest load" test, tests:29-43: two agents get one conversation each).
- **SLA** (`sla`, service:206-209): pure computation on demand — no scheduler, no stored breach flags; every caller recomputes from the conversation record.
- **Collision** (`startActivity`, service:167-196): every heartbeat re-runs global collision detection; the boolean return is what the UI shows ("Another agent is replying…"); the realtime event fires only for the conversation the caller touched. `stopActivity` is the only cleanup path.
- **First response** (`addNote`, service:161): `firstResponseAt ?? now` — an internal note (not only an outbound reply) stops the first-response SLA clock.
- **Idempotency keys** (service:102, 192): embed `clock.now().getTime()`, so `InProcessRealtime`'s dedupe (in-memory.ts:54-58) only suppresses same-millisecond replays — retried calls at a later instant publish again (see §8).

All state updates are immutable spreads (service:45, 87-91, 135-139, 149-162) — no in-place mutation crosses the repo boundary, and the repo `structuredClone`s besides.

## 4. Ports & adapters

| Port (ports.ts) | Adapter shipped | Prod swap intent |
| --- | --- | --- |
| `SmbRepo` (12-21) | `InMemorySmbRepo` (in-memory.ts:6-42) | database repo (none exists yet) |
| `RealtimePort` (24-26) | `InProcessRealtime` (in-memory.ts:51-59) | "NATS WebSocket adapter is a drop-in swap" (in-memory.ts:50) |
| `Clock` (5-7) | `SystemClock` (in-memory.ts:61-65) | `FakeClock` from `@email-platform/testkit` in tests |
| `IdGenerator` (8-10) | `SequentialIds` (in-memory.ts:67-74) | fine as-is while nothing persists |

No inbound ports — the webmail server actions call the service class directly.

## 5. Persistence ("DB") schema

**None. This service is in-memory only.** `InMemorySmbRepo` holds two `Map`s and an array (in-memory.ts:7-9); every process restart loses all mailboxes, conversations, notes, and presence. The webmail composition root wires it with zero overrides (`apps/webmail/lib/platform.ts:298`) and re-seeds the demo "Support" mailbox with three conversations on every boot (`platform.ts:771-776`). Durability, if desired, means writing a `SmbRepo` adapter at the composition root — the service itself needs no change.

## 6. UI flow (apps/webmail)

- **`app/mail/shared/page.tsx`** — the "Team inbox — Support" page (`force-dynamic`, line 7). Seeds (`ensureSeeded()`, 14), parses `?view=` triage state (15-21), pulls `platform.shared.listConversations(platform.sharedMailboxId)` (22), maps to `{ id, subject, state, assignee }` rows and renders `TriageNav` + `SharedConversationRow` per conversation (30-51).
- **`app/mail/shared/shared-conversation-row.tsx`** — client row. State badges (`STATE_LABEL`, 17-22), assignee line (49), and three buttons: **Assign to me** → `assignToMe` (63-65), **Close/Reopen** → `setState(id,'closed'|'open')` (66-78), **Open** → `simulateCollision`, whose boolean drives the "Another agent is replying to this conversation right now" `role="alert"` banner (51-59, 79-89). Each action runs in a transition then `router.refresh()` (29-33).
- **`app/mail/shared/triage-views.tsx`** — `TriageNav` renders the four deep-linkable triage views Mine/Unassigned/All open/Closed (`?view=`, 6-41, Doc-2 UI-IA-001/004) and an `AdvancedSearchForm` (44-133) that assembles `from:`/`subject:`/`is:unread`/`has:attachment` query syntax.
- **`lib/shared-actions.ts`** — the server actions: `assignToMe` (8-13, assigns `platform.owner` acting as itself then `revalidatePath('/mail/shared')`), `autoAssign` (15-19), `setState` (21-25), and `simulateCollision` (28-32) which starts a `replying` activity as the owner **and** as the seeded second agent `agent@acme.com`, returning `startActivity`'s collision boolean. All bail silently without an actor (`getActor()`).
- **Seed** (`lib/platform.ts:771-776`): creates the `Support` / `support@acme.com` mailbox with the demo owner as manager, adds `agent@acme.com` as agent, opens three conversations ('Refund request #88', 'Login issue', 'Feature question'); `platform.sharedMailboxId` records the id (getter/setter at 602-606).

Note: `autoAssign` exists as an action but no button on the current page invokes it; the triage `view` param is parsed but the row list is not yet filtered by it.

## 7. Tests & enforced invariants

`tests/unit/shared-mailbox.test.ts` (95 lines, vitest, `FakeClock` pinned to 2026-06-01T09:00Z):

| Block | Enforces |
| --- | --- |
| membership + ACL (12-26) | viewer cannot `assign` nor `addMember` → `PermissionDeniedError` (SYS-SMB-001/002). |
| assignment + workflow (28-54) | auto-assign load-balances two agents onto different conversations, forces state `assigned`, publishes exactly 2 `smb.assignment.changed` events; `canTransition('open','closed')` true, `('closed','pending')` false; transitioning a closed conversation to `pending` rejects (SYS-SMB-003/006). |
| notes + @mentions (56-66) | `parseMentions` extracts `['alice','bob@acme.com']`; a note records `mentions: ['lead']` and sets `firstResponseAt` (SYS-SMB-004). |
| presence + collision (68-83) | first `startActivity` false, second (other user) true; `replyingCollision` true; `smb.collision.detected` published; after `stopActivity` the replying collision clears (SYS-SMB-005). |
| SLA (85-95) | +2h on a 30/60-minute policy breaches both first-response and resolution (SYS-SMB-007). |

## 8. Risks / gaps

1. **Presence never time-expires** — `PresenceEntry.at` is stored (presence.ts:8) but no reaper, TTL, or staleness filter exists anywhere; the only removal is an explicit `stopActivity` (service:198-200). A crashed tab / dropped session leaves a ghost entry that produces **false collisions forever**. Fix shape: filter `presence()` by `at > now - N seconds` or reap in the repo.
2. **Idempotency keys are not idempotent** — embedding `clock.now().getTime()` (service:102, 192) means a retried publish at any later millisecond gets a fresh key and passes the `InProcessRealtime` dedupe (in-memory.ts:54-58). Against a real NATS adapter this defeats redelivery protection. A monotonic per-conversation sequence or content hash would be correct.
3. **`assign` bypasses the workflow table** — forcing `assigned`/`open` (service:90) means assigning a `closed` conversation silently reopens it as `assigned`, a transition `VALID_TRANSITIONS` forbids.
4. **No permission gate on `openConversation`, non-close transitions, or reads** — `listConversations`/`getMailbox` don't check `smb.view`; the demo UI acts as the owner so it never shows, but any future multi-user surface must add checks.
5. **In-memory only** — restart loses everything (§5); acceptable for the demo, but the seed rebuilds a *different* world each boot (SequentialIds restart at 1, which is safe only because the store resets with it — the exact hazard external-mailbox's `RandomIds` comment warns about).
6. **UI gaps** — the triage `view` filter isn't applied to rows and `autoAssign` has no button (§6); notes/mentions and SLA have service + tests but no page surface yet.
7. **`autoAssign` load map counts only assigned conversations** (service:112-115) — `pending` conversations with an assignee count toward load (good) but unassigned-open ones do not; fine, just worth knowing when reasoning about fairness.
