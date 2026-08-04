# tasks — Deep Dive

> Two subsystems in one package: **SYS-TSK-001**, a per-user personal to-do list (`Task`), and **SYS-TSK-002**, a full Plane/Linear-style work-management module (projects, editable state sets, work items with sub-items/relations/links, labels, cycles, modules, comments, append-only activity). Capability **CAP-TSK** (`services/tasks/README.md:9-12` — the README documents only SYS-TSK-001; SYS-TSK-002 exists in doc-comments and code).

All paths below are relative to `/Users/syamraju/Projects/Mailbox/email-platform/services/tasks/` unless prefixed with `apps/webmail/` (then relative to `/Users/syamraju/Projects/Mailbox/email-platform/`).

---

## 1. Source map — every file

Hexagonal layout (`README.md:20-31`): `src/domain` → `src/application` → `src/ports` → `src/adapters`; dependency direction CI-enforced by dependency-cruiser.

### `src/domain/task.ts` (24 lines) — SYS-TSK-001
- `Task` (`:5-14`) — `{ id, ownerId, title, notes?, done, dueDate?: string | null, createdAt }`. `dueDate` is "ISO date (YYYY-MM-DD) or a full ISO timestamp; null/undefined means no due date" (`:11`). All timestamps are ISO **strings** (no Date objects → no (de)serialize hooks needed in the file store).
- `toggleDone` (`:17-19`) and `setDone` (`:22-24`) — immutable copies.

### `src/domain/work-project.ts` (42 lines) — SYS-TSK-002 project aggregate
- `Project` (`:7-23`) — see §2. `nextSeq` is the per-project counter for the next item number (`:2-4`, `:19`).
- `IDENTIFIER_RE = /^[A-Z][A-Z0-9]{0,5}$/` (`:25`); `isValidIdentifier` (`:28-30`) — 1–6 uppercase alphanumerics starting with a letter.
- `deriveIdentifier` (`:33-37`) — "Website Revamp" → "WEB"; strips non-alphanumerics, takes 3 letters, falls back to `PRJ`, prefixes `P` if the candidate starts with a digit.
- `itemKey` (`:40-42`) — `` `${identifier}-${seq}` `` e.g. `WEB-42`.

### `src/domain/work-state.ts` (44 lines) — workflow states
- `StateGroup` (`:7`) and `STATE_GROUPS` (`:9-15`) — the **five fixed groups** `backlog | unstarted | started | completed | cancelled` that "drive progress math and board ordering" (`:2-4`).
- `WorkState` (`:17-27`) — `{ id, projectId, name, group, color, order, isDefault }`.
- `DEFAULT_STATES` (`:30-38`) — the seed set every new project starts with: Backlog/Todo/In Progress/Done/Cancelled, one per group; **Todo (unstarted) is the single default**.
- `compareStates` (`:41-44`) — group order, then in-group `order`, then name.

### `src/domain/work-item.ts` (78 lines) — the issue aggregate
- `Priority` + `PRIORITIES` (`:7-9`) — `urgent | high | medium | low | none`.
- `RelationType` (`:11`) — `blocks | blocked_by | relates_to | duplicate_of`; `WorkItemRelation` (`:13-16`); `WorkLink` (`:18-22`).
- `WorkItem` (`:24-51`) — see §2.
- `inverseRelation` (`:54-65`) — the mirror written on the other item: `blocks ↔ blocked_by`; **`duplicate_of` → `relates_to`** (asymmetric on purpose — the duplicate points at the canonical item, the canonical item merely "relates"); `relates_to` → itself.
- `priorityRank` (`:68-70`); `isOverdue` (`:73-78`) — `dueDate < today && !completedAt`.

### `src/domain/work-meta.ts` (56 lines) — labels, cycles, modules
- `WorkLabel` (`:6-12`) — `{ id, projectId, name, color }`.
- `Cycle` (`:14-25`) — time-boxed iteration, optional `startDate`/`endDate` (ISO dates).
- `ModuleStatus` + `MODULE_STATUSES` (`:27-35`) — `planned | in_progress | paused | completed | cancelled`; `WorkModule` (`:37-50`) with `leadId` and window dates.
- `isActiveCycle` (`:53-56`) — inclusive on both bounds; open bounds never match.

### `src/domain/work-collab.ts` (29 lines) — comments + activity
- `WorkComment` (`:6-13`) — `{ id, itemId, authorId, body, createdAt, editedAt? }`.
- `WorkActivity` (`:20-29`) — `{ id, itemId, projectId, actorId, at, field, from?, to? }`. Documented contract (`:15-19`): `field` is a stable machine key; **`from`/`to` hold *display values* resolved at write time** (state names, label names, user ids) "so the trail stays readable even after the referenced entity is renamed or deleted".

### `src/application/tasks-service.ts` (85 lines) — SYS-TSK-001 use cases
- `TasksDeps` (`:5-9`), `CreateTaskInput` (`:11-15`), `UpdateTaskPatch` (`:17-22`).
- `TasksService` (`:24-85`): `createTask` (`:28-42`) trims the title and throws `ValidationError` when empty; `toggleTask` (`:45-50`) via the immutable domain helper; `updateTask` (`:52-65`) key-presence patch semantics with re-validated title; `deleteTask` (`:67-70`); `listTasks` (`:73-78`) newest-first by `createdAt` with **id as a deterministic tiebreak**; `require` (`:80-84`) → `NotFoundError`.

### `src/application/work-diff.ts` (43 lines) — pure activity diff helpers
- `FieldChange` (`:6-10`).
- `diffScalar` (`:13-21`) — normalizes undefined→null, emits one change or null.
- `diffList` (`:27-43`) — set-diff for multi-value fields; addition = `{from: null, to: name}`, removal = `{from: name, to: null}`; `nameOf` resolves display names (caller supplies the resolver — write-time resolution again).

### `src/application/work-service.ts` (980 lines) — SYS-TSK-002 orchestration
- Deps + inputs (`:28-85`): `CreateProjectInput`, `UpdateProjectPatch`, `CreateItemInput`, `UpdateItemPatch` (a `Partial<CreateItemInput>`, `:69`), `CycleInput`, `ModuleInput`.
- Module-level helpers: `PROJECT_COLORS` palette (`:87-96`), `ISO_DATE_RE` (`:98`), `paletteColor` — deterministic name-hash palette pick (`:100-103`, `hashCode` `:973-980`), `assertIsoDate` (`:105-109`), `normDate` (empty string → null, `:111-113`), `dedupe` (`:115-117`).
- Class doc (`:119-124`): "**Every mutation validates cross-aggregate references so a repo can never hold an item pointing at another project's state, cycle, label or module.**"
- Method inventory (details in §3):
  - Projects: `createProject :130-169`, `updateProject :171-198`, `archiveProject :200-205`, `restoreProject :207-212`, `deleteProject :214-235` (hard cascade), `listProjects :237-243`, `getProject :245-247`.
  - States: `listStates :251-254`, `createState :256-276`, `updateState :278-294`, `setDefaultState :297-305`, `deleteState :307-318`.
  - Labels: `listLabels :322-325`, `createLabel :327-346`, `updateLabel :348-355`, `deleteLabel :357-368`.
  - Cycles: `listCycles :372-379`, `createCycle :381-392`, `updateCycle :394-399`, `deleteCycle :401-407`, `cycleFields :409-422`.
  - Modules: `listModules :426-431`, `createModule :433-444`, `updateModule :446-451`, `deleteModule :453-464`, `moduleFields :466-484`.
  - Items: `createItem :488-527`, `updateItem :529-564`, `deleteItem :567-574`, `archiveItem :576-582`, `restoreItem :584-590`, `listItems :592-599`, `getItem :601-603`, `listChildren :605-608`, `listAssignedItems :611-613`, `listCreatedItems :616-618`, `listUserItems :620-626`, `keyOf :629-632`.
  - Relations: `addRelation :636-660`, `removeRelation :662-686`.
  - Links: `addLink :690-703`, `removeLink :705-712`.
  - Comments/activity: `addComment :716-730`, `editComment :732-745`, `deleteComment :747-752`, `listComments :754-759`, `listActivity :761-764`.
  - Private: `require*` guards `:768-808`, `checkPriority :810-813`, `assertIdentifierFree :815-820`, `assertItemRefs :823-854`, `assertNoParentCycle :857-867`, `itemChanges :870-935`, `log :937-951`, `purgeItemRecords :954-970`.

### `src/ports/outbound/repositories.ts` (16 lines)
`Clock` (`:3-5`), `IdGenerator` (`:7-9`), `TaskRepo` (`:11-16`) — save/get/listByOwner/delete.

### `src/ports/outbound/work-repos.ts` (25 lines)
- `EntityRepo<T extends {id}>` (`:8-13`) — minimal keyed CRUD (save/get/list/delete); "filtering happens in the service layer" (`:7`).
- `WorkRepo` (`:16-25`) — **one store per aggregate behind a single injected port**: `projects, states, labels, cycles, modules, items, comments, activity`.

### `src/adapters/outbound/in-memory.ts` (34 lines)
`SystemClock` (`:4-8`), `SequentialIds` (`:10-17`, per-prefix counter, resets each boot), `InMemoryTaskRepo` (`:19-34`).

### `src/adapters/outbound/work-in-memory.ts` (48 lines)
- **`RandomIds`** (`:15-19`) — `` `${prefix}-${randomUUID()}` ``. Doc-warning (`:10-14`): "Collision-resistant ids for DURABLE stores. SequentialIds restarts at 1 on every process boot and collides with already-persisted records (same failure the mailbox hit) — **never use it when a File repo is wired in**."
- `MapRepo<T>` (`:21-36`) and `InMemoryWorkRepo` (`:39-48`) — eight MapRepos, "volatile WorkRepo for demo/local and unit tests".

### `src/adapters/outbound/file-store.ts` (96 lines)
- `JsonKeyedStore<T>` (`:12-72`, **exported** here unlike calendar's private copy) — same durable contract: mtime-aware Map hydration (`:22-44`), ENOENT → empty store, any other stat/read/parse error propagates loudly (`:26-36`), serialized atomic writes (temp + rename, `0600`, write-chain) (`:46-55`). No (de)serialize hooks — every tasks/work aggregate stores dates as ISO strings natively.
- `FileTaskRepo` (`:79-96`) — one file `<dir>/tasks.json` keyed by task id, all owners in one file, `listByOwner` filters in memory (`:74-78`).

### `src/adapters/outbound/work-file-store.ts` (56 lines)
- `FileEntityRepo<T>` (`:10-28`) — `EntityRepo` over a `JsonKeyedStore` keyed by `id`.
- `FileWorkRepo` (`:35-56`) — **one JSON file per aggregate under `<dir>/work/`**: `projects.json, states.json, labels.json, cycles.json, modules.json, items.json, comments.json, activity.json` (`:45-55`). Doc contract (`:30-34`): "same durability contract as FileTaskRepo. **Pair with RandomIds** — sequential ids collide with persisted records after a restart."

### `src/index.ts` (50 lines)
- Re-exports everything (`:1-14`).
- `createTasks` (`:21-32`) — defaults `InMemoryTaskRepo` + `SystemClock` + `SequentialIds`.
- `createWork` (`:39-50`) — defaults `InMemoryWorkRepo` + `SystemClock` + `SequentialIds`; doc (`:34-38`): "durable deployments must inject FileWorkRepo AND RandomIds **together**". Nothing enforces the pairing at runtime — convention only (§8).

### Tests
- `tests/unit/tasks.test.ts` (113 lines) — SYS-TSK-001 domain, CRUD, file repo. §7.
- `tests/unit/work.test.ts` (349 lines) — SYS-TSK-002 across all aggregates + durable repo. §7.

---

## 2. Domain model — fields and invariants

### Task (SYS-TSK-001, `src/domain/task.ts:5-14`)

| Field | Type | Invariants |
| --- | --- | --- |
| `id` | string | `ids.next('tsk')` (`tasks-service.ts:32`). |
| `ownerId` | string | Single-owner list; `listTasks` scoped per owner (`:73-78`). |
| `title` | string | Trimmed, non-empty (create `:29-30`, update `:54-55`). |
| `notes` | string? | Trimmed; empty → undefined (`:35`, `:59`). |
| `done` | boolean | Starts false; flipped immutably. |
| `dueDate` | string \| null | Optional; passed through unvalidated (UI supplies YYYY-MM-DD). |
| `createdAt` | string (ISO) | Clock at create; drives newest-first ordering with id tiebreak (`:73-78`). |

### Project (`src/domain/work-project.ts:7-23`)

| Field | Type | Invariants |
| --- | --- | --- |
| `id` | string | `prj-*`. |
| `name` | string | Trimmed, non-empty (`work-service.ts:131-132`, `:173-174`). |
| `identifier` | string | Matches `^[A-Z][A-Z0-9]{0,5}$`; uppercased on input; **unique across ALL projects (archived included)** — `assertIdentifierFree` scans `projects.list()` unfiltered (`:815-820`); re-checked on change (`:176-182`). Derived from name when omitted (`:133`). |
| `description`, `icon` | string? | Trimmed; empty → undefined. |
| `color` | string | Hex; explicit or deterministic `paletteColor(name)` (`:144`). |
| `leadId` | string \| null | Not required to be a member — but at create it is folded into `memberIds` (`:147-151`). |
| `memberIds` | string[] | Deduped; creator + lead always included at create (`:147-151`). No enforcement that item assignees are members. |
| `nextSeq` | number | Starts at 1 (`:152`); consumed then incremented by `createItem` (`:501`, `:523`) — item numbers are never reused, even after item deletion. |
| `createdBy`, `createdAt` | string | Actor + ISO clock. |
| `archivedAt` | string \| null? | Soft archive; archived projects excluded from `listProjects` default and from My-Work queries (`:237-243`, `:620-626`). |

### WorkState — five groups (`src/domain/work-state.ts`)
Invariants: every state belongs to one of the 5 fixed groups; **exactly one default per project** — `setDefaultState` clears every other default in the same project before setting (`work-service.ts:297-305`), `createState` makes the first-ever state default (`:272`), `deleteState` refuses to delete the default (`:310`) and requires a fallback default to exist (`:311-312`); new-project seeding writes the five `DEFAULT_STATES` with `order = index` (`:157-167`); ordering by `compareStates`.

### WorkItem (`src/domain/work-item.ts:24-51`)

| Field | Type | Invariants |
| --- | --- | --- |
| `id` | string | `wit-*`. |
| `projectId` | string | Immutable in practice (no patch key moves an item between projects). |
| `seq` | number | Per-project sequential from `project.nextSeq` (`work-service.ts:501`); rendered as `IDENTIFIER-seq` via `keyOf` (`:629-632`). |
| `title` | string | Trimmed, non-empty (`:490-491`, `:531-532`). |
| `description` | string? | Trimmed at create; update passes through verbatim (`:545`). |
| `stateId` | string | Must belong to the item's project (`assertItemRefs :828-832`); defaults to the project default state, else first state; "project has no states" → ValidationError (`:493-494`). |
| `priority` | Priority | Validated against `PRIORITIES` (`checkPriority :810-813`). |
| `assigneeIds` | string[] | Deduped; **no membership/authz validation** (§8). |
| `labelIds` | string[] | Deduped; every label must be same-project (`:833-837`). |
| `startDate`, `dueDate` | string \| null | `YYYY-MM-DD` regex-validated (`assertIsoDate :105-109`); empty string normalized to null (`normDate`). |
| `parentId` | string \| null | Same-project parent (`:848-851`); **no ancestor cycles** — `assertNoParentCycle` walks the chain with a visited-set (`:852`, `:857-867`). Children re-attach to the grandparent when the parent is deleted (`:569-571`). |
| `cycleId` | string \| null | Same-project cycle (`:838-842`); detached (set null) when the cycle is deleted (`:401-407`). |
| `moduleIds` | string[] | Deduped; same-project (`:843-847`); detached on module delete (`:453-464`). |
| `relations` | WorkItemRelation[] | Always mirrored on the other item with `inverseRelation` (§3); cleaned from other items when this item is deleted (`purgeItemRecords :962-969`). |
| `links` | WorkLink[] | http(s)-only URLs (`:697`); link ids `lnk-*`. |
| `estimate` | number \| null | Story points; unvalidated numeric. |
| `createdBy`, `createdAt`, `updatedAt` | string | `updatedAt` bumped on every `updateItem` (`:558`). |
| `completedAt` | string \| null | **Derived from the state's group** — see completion transitions in §3. Set at create when the initial state is in the `completed` group (`:519`). |
| `archivedAt` | string \| null? | Soft archive with its own activity entries (`:576-590`). |

### Cycle / WorkModule / WorkLabel (`src/domain/work-meta.ts`)
- Cycle invariant: `endDate >= startDate` when both set (`cycleFields :418-420`); dates ISO-validated.
- Module invariant: status ∈ `MODULE_STATUSES` (`moduleFields :471-473`); dates ISO-validated.
- Label invariant: **name unique per project, case-insensitive** (`createLabel :334-337`). (`updateLabel` does not re-check uniqueness — §8.)

### WorkComment / WorkActivity (`src/domain/work-collab.ts`)
- Comments are **author-owned**: only the author may edit (`work-service.ts:734-735`) or delete (`:749-750`) — the only authz rule in the entire module.
- Activity is **append-only** (no update/delete API besides the item/project purge cascades) with **write-time display resolution**: `itemChanges` (`:870-935`) resolves state names (`:879-885`), label names (`:897-904`), cycle names (`:905-913`), module names (`:914-921`) and parent item keys (`:922-933`) at the moment of the change; assignees are recorded as raw ids (`:896`); description changes are recorded as an opaque `{from: null, to: 'updated'}` (`:876-878`, deliberately not storing body text). A batch of changes from one update shares a single `at` timestamp (`log :937-951`).

---

## 3. Application logic (WorkService)

### Cross-aggregate validation — `assertItemRefs` (`work-service.ts:823-854`)
Called from both `createItem` (`:495`, with the resolved stateId folded in) and `updateItem` (`:535`). Checks, per patch key:
- `stateId !== undefined` → state exists and `state.projectId === projectId`.
- every `labelIds` entry → label exists, same project.
- `cycleId != null` → cycle exists, same project.
- every `moduleIds` entry → module exists, same project.
- `parentId != null` → parent exists, same project, and (updates only) `assertNoParentCycle`.

**The null-vs-undefined contract**: scalar refs use `!= null`, so `cycleId: null` / `parentId: null` (an explicit *detach*) skips validation entirely, while `undefined` (key absent) means "leave unchanged" and also skips. Only a real id triggers the existence/project check. This is what lets `deleteCycle`'s detach write `cycleId: null` through `items.save` and lets `updateItem` patches clear a parent without lookups.

### Completion transitions (`updateItem :536-560`)
`nextState.group === 'completed'` drives `completedAt`:
- moving **into** a completed-group state stamps `completedAt = now` — unless it was already completed, in which case the original timestamp is **preserved** (`wasCompleted ? existing.completedAt : now`, `:559`);
- moving **out** clears it to null;
- `createItem` stamps it immediately when the item is born in a completed state (`:519`).
Test: `work.test.ts:149-161`.

### Item numbering (`createItem :488-527`)
`seq = project.nextSeq` is read from the project, then the project is saved back with `nextSeq + 1` **before** the item is saved (`:523-524`). Two writes, no transaction — a crash between them burns a number (benign); concurrent creates could race under a multi-writer deployment (§8).

### Cascade deletes
- **`deleteProject`** (`:214-235`) — hard cascade in service code, sequential per-record deletes: every item (archived included) → `purgeItemRecords` (its comments, activity, and inbound relations on other items) then the item itself; then all states, labels, cycles, modules of the project; finally the project. No transaction — a crash mid-loop leaves partial state (§8). Test: `work.test.ts:103-107`.
- **`deleteItem`** (`:567-574`) — children re-parent to the deleted item's own parent (grandparent, or root when null) (`:569-571`); then `purgeItemRecords` removes its comments/activity and strips every relation on other items that points at it (`:954-970`). Test: grandchild re-parents upward (`work.test.ts:172-179`); relations cleaned (`:193-196`).
- **`deleteState`** (`:307-318`) — guarded: default state undeletable; items in the deleted state are migrated to the project default **via `updateItem`** (`:313-316`), so each migration lands in the activity trail with resolved state names; then the state row is deleted.
- **`deleteLabel` / `deleteCycle` / `deleteModule`** (`:357-368`, `:401-407`, `:453-464`) — detach the reference from every item (filter / null out), then delete the row. These detaches write `items.save` directly (not `updateItem`), so **they do not generate activity entries** — but past activity remains readable thanks to write-time name resolution.

### Relation mirroring (`addRelation :636-660`, `removeRelation :662-686`)
- Self-relation rejected (`:642`). Adding `A blocks B` writes `{blocks, B}` on A and the mirror `{blocked_by, A}` on B via `inverseRelation` (`:650-653`); both sides are idempotent (duplicate detection on each side, `:645`, `:651-653`). Activity logs `relation` with the other item's **key** (`WEB-2`) resolved at write time (`:656-658`).
- Removing strips the pair from both sides; if the other item no longer exists, only the local side is cleaned and no activity entry is written (`:669`, `:675-684`).
- `duplicate_of` mirrors as `relates_to` (`work-item.ts:60-61`) — so removing a `duplicate_of` removes the other side's `relates_to` mirror.

### My-Work queries (`listAssignedItems`/`listCreatedItems` → `listUserItems :620-626`)
Live (non-archived) items in **live projects only** — a `Set` of unarchived project ids gates the filter; sorted by `updatedAt` desc with id tiebreak. Test: archiving a project removes its items from My Work (`work.test.ts:210-220`).

### Activity pipeline
`updateItem` → `itemChanges(before, after)` (`:870-935`) → `log` (`:937-951`) which mints one `act-*` row per change, all sharing one `at`. `createItem` logs `{field: 'created', to: title}` (`:525`); archive/restore log `archived` transitions (`:580`, `:588`); links log the URL (`:701`, `:710`).

### TasksService (SYS-TSK-001, `tasks-service.ts`)
Small CRUD with trim-validation and newest-first listing; no authz beyond the ownerId scoping the caller passes (webmail always passes `platform.owner`).

---

## 4. Ports & adapters

| Port | Production adapter | Demo/test adapter |
| --- | --- | --- |
| `TaskRepo` (`repositories.ts:11-16`) | `FileTaskRepo` — `<dir>/tasks.json` (`file-store.ts:79-96`) | `InMemoryTaskRepo` (`in-memory.ts:19-34`) |
| `WorkRepo` — 8 × `EntityRepo` (`work-repos.ts:16-25`) | `FileWorkRepo` — 8 files under `<dir>/work/` (`work-file-store.ts:35-56`) | `InMemoryWorkRepo` (`work-in-memory.ts:39-48`) |
| `Clock` | `SystemClock` | fixed dates in tests |
| `IdGenerator` | **`RandomIds`** (`work-in-memory.ts:15-19`) — required with File repos | `SequentialIds` (`in-memory.ts:10-17`) — default in `createTasks`/`createWork` |

Composition roots: `createTasks` (`index.ts:21-32`) and `createWork` (`index.ts:39-50`). The webmail platform wires the durable pair correctly for work — `new FileWorkRepo(tasksStoreDir)` **and** `ids: new WorkRandomIds()` together (`apps/webmail/lib/platform.ts:372-375`) — while the personal-task repo keeps default sequential ids over `FileTaskRepo` (`:363-368`; see §8).

There are no notification/imip-style outbound ports here: the module is pure CRUD + invariants; all delivery/display is in the webmail layer.

---

## 5. Persistence ("DB") schema

Store directory resolution (`apps/webmail/lib/platform.ts:360-375`): `TASKS_STORE_DIR` env wins, else `<IDENTITY_STORE_DIR>/tasks`, else fully in-memory (demo). Both subsystems share the same base dir.

### `FileTaskRepo` → `<TASKS_STORE_DIR>/tasks.json`
One JSON array holding **every owner's** tasks, keyed by `id`; `listByOwner` filters in memory (`file-store.ts:74-78`). Atomic temp+rename writes, mode `0600`, mtime-aware reload (§1). Example record:

```json
{
  "id": "tsk-1",
  "ownerId": "me@acme.com",
  "title": "Buy oat milk",
  "done": false,
  "dueDate": "2026-07-10",
  "createdAt": "2026-07-05T09:00:00.000Z"
}
```

### `FileWorkRepo` → one JSON file per aggregate under `<TASKS_STORE_DIR>/work/`
(`work-file-store.ts:45-55`) — each file is an mtime-aware atomic `JsonKeyedStore` array keyed by `id`. No Date↔ISO hooks anywhere: all temporal fields are already ISO strings in the domain model.

| File | Aggregate | Fields (all JSON-native) |
| --- | --- | --- |
| `projects.json` | `Project` | `id, name, identifier, description?, color, icon?, leadId?, memberIds[], nextSeq, createdBy, createdAt, archivedAt?` |
| `states.json` | `WorkState` | `id, projectId, name, group, color, order, isDefault` |
| `labels.json` | `WorkLabel` | `id, projectId, name, color` |
| `cycles.json` | `Cycle` | `id, projectId, name, description?, startDate?, endDate?, createdBy, createdAt` |
| `modules.json` | `WorkModule` | `id, projectId, name, description?, status, leadId?, startDate?, endDate?, createdBy, createdAt` |
| `items.json` | `WorkItem` | `id, projectId, seq, title, description?, stateId, priority, assigneeIds[], labelIds[], startDate?, dueDate?, parentId?, cycleId?, moduleIds[], relations[], links[], estimate?, createdBy, createdAt, updatedAt, completedAt?, archivedAt?` |
| `comments.json` | `WorkComment` | `id, itemId, authorId, body, createdAt, editedAt?` |
| `activity.json` | `WorkActivity` | `id, itemId, projectId, actorId, at, field, from?, to?` |

Example records:

```json
// projects.json entry
{
  "id": "prj-6f0c…", "name": "Website Revamp", "identifier": "WEB",
  "description": "Marketing site redesign…", "color": "#3b82f6", "icon": "🌐",
  "leadId": "me@acme.com", "memberIds": ["me@acme.com", "sam@acme.com", "ada@partner.com"],
  "nextSeq": 9, "createdBy": "me@acme.com", "createdAt": "2026-08-01T04:12:00.000Z"
}

// items.json entry
{
  "id": "wit-a1b2…", "projectId": "prj-6f0c…", "seq": 4,
  "title": "Fix pricing table flash of unstyled content",
  "stateId": "sta-77…", "priority": "urgent",
  "assigneeIds": ["me@acme.com", "sam@acme.com"], "labelIds": ["lbl-bug…"],
  "startDate": null, "dueDate": "2026-08-03", "parentId": null,
  "cycleId": "cyc-s1…", "moduleIds": ["mod-mkt…"],
  "relations": [{ "type": "blocks", "itemId": "wit-audit…" }],
  "links": [], "estimate": null,
  "createdBy": "sam@acme.com", "createdAt": "2026-08-01T04:12:05.000Z",
  "updatedAt": "2026-08-02T10:00:00.000Z", "completedAt": null
}

// activity.json entry — display values frozen at write time
{
  "id": "act-9c…", "itemId": "wit-a1b2…", "projectId": "prj-6f0c…",
  "actorId": "sam@acme.com", "at": "2026-08-02T10:00:00.000Z",
  "field": "state", "from": "Todo", "to": "In Progress"
}
```

### RandomIds pairing requirement
`FileWorkRepo`'s own doc (`work-file-store.ts:32-34`), `RandomIds`' doc (`work-in-memory.ts:10-14`) and `createWork`'s doc (`index.ts:34-38`) all state the same rule: durable repo ⇒ UUID ids, because `SequentialIds` restarts at 1 per boot and its `put` upserts would silently overwrite persisted records. Enforced only by convention + the durable-repo test (`work.test.ts:344-347` asserts a fresh instance's new item collides with nothing and continues the seq at 2). The webmail wiring honours it for work (`platform.ts:372-375`); note the *personal* `FileTaskRepo` is wired **without** RandomIds (`platform.ts:363-368`) — same theoretical collision class (§8).

---

## 6. UI flow (webmail)

### `/mail/tasks` — workspace overview
`apps/webmail/app/mail/tasks/page.tsx` (force-dynamic, `:8`): loads all live projects, per project the states + items (`:19-31`), the signed-in user's assigned items filtered to live projects (`:33-38`), created-count, member directory, and the **personal checklist** (SYS-TSK-001 list mapped to `TaskItem`, `:41-46`). Renders `<OverviewClient/>` (My Work summary + projects grid with progress) and `<TasksView/>` (the original lightweight to-do UI) (`:58-76`). Personal-task server actions live in `app/mail/tasks/actions.ts` — `addTask` (form action, `:13-25`), `toggleTask` (`:28-32`), `deleteTask` (`:35-39`), each revalidating `/mail/tasks`.

### `/mail/tasks/projects/[projectId]` — project hub
- `projects/[projectId]/layout.tsx` wraps the tabbed shell (`project-tabs.tsx`); subroutes: items hub (`page.tsx`), `cycles/`, `modules/`, `settings/`, and `items/[itemId]` full-page detail.
- `projects/[projectId]/page.tsx` — loads everything through `loadProjectContext` and parses the **URL-driven view config**, then renders `<WorkProvider {...ctx}><WorkItemsView config={config}/></WorkProvider>` (`:16-23`). The view config lives entirely in search params (`work-lib.ts:239-271`): `view` = `board | list | table | calendar` (default board), `group` = state/priority/assignee/label/cycle/module/none, `order` = manual/priority/due/created/updated, plus CSV filters (`state`, `priority`, `assignee`, `label`, `q`). The four view components are `components/board-view.tsx`, `list-view.tsx`, `table-view.tsx`, `calendar-view.tsx`, composed by `components/work-items-view.tsx`; `view-controls.tsx` writes the config back to the URL via `viewConfigParams` (`work-lib.ts:274-285`).

### The three-layer client boundary
- **`work-lib.ts` (522 lines) — the client-safe boundary.** "Client components import ONLY this file so no node-only service code leaks into the browser bundle" (`:1-5`). Contains: mirrored string-literal types (StateGroup/Priority/ModuleStatus/RelationType, `:7-10`), every VM (`MemberVM`…`ItemDetailVM`, `:12-139`), display metadata maps (`:143-190`), pure view logic — `filterItems` (`:299-317`), `orderItems` (`:321-335`), `groupItems` with stable buckets + kept-empty board columns (`:352-420`), `progressOf` using completed/started state groups (`:432-443`) — and **deterministic date formatting**: `shortDate`/`monthYearLabel` use fixed month tables, never `toLocaleDateString`, because these chips also render on the server and a locale-dependent format hydration-mismatches (`:460-471`, `:473-490`); `timeAgo` (`:493-506`) and `activitySentence` (`:509-522`) render the activity trail.
- **`work-vm.ts` (243 lines) — server-only mappers** (`import 'server-only'`, `:1`). `todayIso` (`:27-32`) drives overdue/active-cycle flags; `to*VM` mappers (`:34-112`); `loadMembers` merges identity users, the org directory, project memberIds and extra ids with derived fallback names (`:119-147`); `loadProjectContext` — one parallel load of project/states/labels/cycles/modules/items plus child counts (`:160-184`); `loadItemDetail` — full peek payload: item, parent, children, resolved relations (with cross-project keys + state colors), links, comments, activity (`:187-243`).
- **`work-actions.ts` (410 lines) — exactly 30 `'use server'` actions**, one per WorkService mutation plus one read RPC: projects (create/update/archive/delete — archive & delete `redirect('/mail/tasks')`, `:60-72`), items (create/update/delete/archive/restore), **`getItemDetailAction`** — "server action used as an RPC — no mutation, no revalidate" (`:140-148`), relations (add/remove), links (add/remove), comments (add/edit/delete), states (create/update/delete/setDefault), labels (create/update/delete), cycles (create/update/delete), modules (create/update/delete). Every mutation funnels through `refresh()` = `revalidatePath('/mail/tasks', 'layout')` because "all views project item data" (`:28-31`); all require a session (`requireActor`, `:18-22`).

### Item peek + item page
`components/item-peek.tsx` — client panel opened from any view via WorkContext; loads its data through the `getItemDetailAction` RPC (`:73`, `:82`) rather than a route, so the peek works identically from board/list/table/calendar. `projects/[projectId]/items/[itemId]/page.tsx` renders the same detail as a full page.

### Composition + seed
`platform.ts` exposes `platform.tasks` (TasksService) and `platform.work` (WorkService) as shared singletons (`:485-486`, `:583-584`). Demo profile seeds two projects ("Website Revamp"/WEB with labels, two cycles, two modules, 8 items incl. a sub-item, a `blocked_by` relation, a link and comments; "Mobile App"/MOB with 2 items) via `seedDemoWork` — idempotent, skipped when any project exists (`apps/webmail/lib/work-seed.ts:8-9`; called from `ensureSeeded`, `platform.ts:767-769`).

---

## 7. Tests & enforced invariants

`tests/unit/tasks.test.ts` (113 lines):
- `toggleDone` immutability (`:19-27`).
- Full CRUD lifecycle (`:29-52`); empty-title rejection on create & update (`:53-58`); owner-scoped newest-first list (`:60-67`); NotFound on unknown toggle (`:69-73`).
- `FileTaskRepo`: cross-instance persistence (`:88-97`), upsert-by-id + delete (`:99-107`), empty when file absent (`:109-113`).

`tests/unit/work.test.ts` (349 lines):
- Domain helpers: identifier validation/derivation incl. `'!!!' → 'PRJ'` (`:28-36`); item keys + relation mirrors incl. `duplicate_of → relates_to` (`:38-44`); overdue and active-cycle windows incl. open-bound = never active (`:46-64`).
- Projects/states: default 5-state seed in group order with exactly one default; duplicate identifier and invalid `9X` rejected (`:68-87`); update/archive/restore/hard-delete cascade — deleted project's item 404s and its comments vanish (`:89-107`); custom state ordering (`order` > sibling), guarded default-delete, item migration to default on state delete, default switching leaves exactly one default (`:109-130`).
- Items: per-project sequential seq + `WEB-2` key; cross-project stateId rejected (`:134-147`); **completion transitions** — completedAt set on move to Done, cleared on reopen (`:149-161`); sub-items, ancestor-loop rejection, grandchild re-parenting on middle delete (`:163-179`); relation mirroring both ways, cleanup on remove and on delete, self-relation rejected (`:181-197`); archive/restore visibility (`:199-208`); My-Work scoped to live projects (`:210-220`).
- Labels/cycles/modules: case-insensitive label uniqueness + detach-on-delete (`:224-232`); cycle date-window validation + detach (`:234-252`); module status lifecycle + detach (`:254-266`).
- Comments/activity: author-only edit/delete, ordering (`:270-284`); **readable activity trail** — created actor, state `Todo → Done` with resolved names, priority, assignee, label name, due date (`:286-307`); link URL validation + add/remove logging (`:309-321`).
- Durable file repo: every aggregate persists across a fresh `FileWorkRepo` + `RandomIds` composition; the 5 states survive; **RandomIds never collide after "restart" and seq continues at 2** (`:324-348`).

---

## 8. Risks / gaps

1. **No authorization model on work management.** Any authenticated `actorId` can mutate any project, item, state, label, cycle or module — `requireActor` in the webmail actions only checks *a* session exists (`apps/webmail/app/mail/tasks/work-actions.ts:18-22`), and the service checks nothing: `memberIds` is decorative. The only author-gated operations are comment edit/delete (`work-service.ts:734-735`, `:749-750`).
2. **SequentialIds+File pairing is convention-only.** Three doc-comments demand RandomIds with `FileWorkRepo` (`work-file-store.ts:32-34`, `work-in-memory.ts:10-14`, `index.ts:34-38`) but nothing enforces it at runtime — `createWork({repo: new FileWorkRepo(dir)})` without an ids override happily runs the colliding default. The webmail work wiring is correct (`platform.ts:372-375`); the personal `FileTaskRepo` used to be wired with default `SequentialIds` (restart ⇒ `tsk-1` collides with a persisted `tsk-1` and `save`'s upsert overwrites it) — ✅ FIXED (2026-08-04): webmail `platform.ts` now wires `createTasks({ repo: taskRepo, ids: new WorkRandomIds() })` (`platform.ts:385-387`); regression test `tests/unit/task-id-uniqueness.test.ts`.
3. **`deleteProject` cascade is not transactional** (`work-service.ts:214-235`). Dozens of sequential single-record deletes across 8 files; a crash mid-cascade leaves orphaned states/labels/items referencing a still-listed or half-deleted project. Same for `deleteItem`'s multi-step purge.
4. **`createItem` seq allocation races** (`:501`, `:523-524`): read `nextSeq`, save project, save item — two writers can mint the same seq (item *ids* stay unique, but `WEB-42` could appear twice). Single-writer assumption inherited from the file store (`file-store.ts:9-10`).
5. **Whole-collection scans everywhere.** `EntityRepo.list()` + service-side filtering means every `listItems`/`deleteLabel`/`purgeItemRecords` walks all items across all projects; `activity.json` grows unboundedly (append-only) and is fully deserialized per read. Fine at demo scale, a scaling cliff later.
6. **State-group edits don't reconcile `completedAt`.** `updateState` may move a state to/from the `completed` group (`:278-294`) without touching items in it — those items' `completedAt` now disagrees with `progressOf` math (`work-lib.ts:432-443`) until each item is next updated.
7. **`updateLabel` skips the uniqueness check** that `createLabel` enforces (`:327-346` vs `:348-355`) — renaming can create case-insensitive duplicates.
8. **Detaches bypass the activity trail.** `deleteLabel`/`deleteCycle`/`deleteModule` write `items.save` directly (`:357-368`, `:401-407`, `:453-464`), so items silently lose references with no `WorkActivity` entry (contrast `deleteState`, which routes through `updateItem` precisely to log the migration, `:307-318`).
9. **The null-vs-undefined contract is subtle and load-bearing** (`assertItemRefs :838`, `:848`): `!= null` means explicit-null detaches skip validation. Correct today, but a future strict-equality "cleanup" would break detach flows; conversely a caller sending `cycleId: null` when they meant "unchanged" silently detaches.
10. **README understates the package** (`README.md:11-12` lists only SYS-TSK-001); SYS-TSK-002 — 980 lines of service plus 8 aggregates — exists only in code/doc-comments and this document.
11. **`JsonKeyedStore` duplication** — the tasks copy (`file-store.ts:12-72`) is near-identical to calendar's and identity-directory's; three drifting implementations of the same durability contract (shared-extraction candidate).
12. **Every mutation revalidates the whole `/mail/tasks` layout** (`work-actions.ts:29-31`) — correct-by-construction but means any comment keystroke-save re-renders every open tasks view; acceptable now, worth scoping if the section grows.
