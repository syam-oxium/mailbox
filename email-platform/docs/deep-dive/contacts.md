# contacts — Deep Dive

> Personal contacts + the organization's Global Address List (GAL): CRUD with cross-field search, groups as send-to lists, vCard 3.0 / CSV import-export, ranked compose autocomplete, dedupe/merge without field loss, and policy-gated auto-collection of recipients. Capability **CAP-CON** (spec §4.16); acceptance criteria **SYS-CON-001…008**; architecture rules SYS-ARCH-002/003, SYS-ENG-001/002.

Package: `@email-platform/contacts` — `services/contacts/`. Pure hexagonal service; **all adapters are in-memory**. Consumed by webmail as `platform.contacts` (and its `InMemoryDirectory` as `platform.directory`) — `apps/webmail/lib/platform.ts:359`, `:483-484`.

---

## 1. Source map — every file

```
services/contacts/
├── src/
│   ├── domain/
│   │   ├── contact.ts        (63 lines)   entity + cross-field search
│   │   ├── vcard.ts          (121 lines)  vCard 3.0 export/parse + CSV export
│   │   ├── dedupe.ts         (56 lines)   duplicate detection + lossless merge
│   │   └── autocomplete.ts   (50 lines)   weighted, deduped suggestions
│   ├── application/contacts-service.ts (212 lines)  orchestrator
│   ├── ports/outbound/ports.ts (33 lines) ContactsRepo, DirectoryPort, Clock, IdGenerator
│   ├── adapters/outbound/in-memory.ts (57 lines)   SystemClock, SequentialIds, InMemoryContactsRepo, InMemoryDirectory
│   └── index.ts              (52 lines)   barrel + createContacts() factory
└── tests/unit/contacts.test.ts (150 lines)
```

### `src/domain/contact.ts` — entity + search (SYS-CON-001)

| Lines | What |
| --- | --- |
| 5–13 | `ContactEmail { type: 'work'\|'home'\|'other', address }`; `ContactPhone { type: 'work'\|'home'\|'mobile'\|'other', number }`. |
| 15–29 | `Contact { id, ownerId, firstName, lastName, org?, title?, emails[], phones[], notes?, groupIds[], source: 'personal'\|'gal', updatedAt: Date }`. GAL entries are read-only for the user (line 26 comment). |
| 31–35 | `ContactGroup { id, ownerId, name }`. |
| 37–40 | `displayName(c)` — `"first last"` trimmed, else `org`, else `'(no name)'`. |
| 42–44 | `primaryEmail(c)` — first email's address or undefined. |
| 46–63 | `matchesQuery(c, query)` — empty query matches everything (49); otherwise joins firstName/lastName/org/title/notes/all emails/all phone numbers into one lower-cased haystack (50–61) and substring-matches. |

### `src/domain/vcard.ts` — vCard 3.0 + CSV (SYS-CON-005/006)

| Lines | What |
| --- | --- |
| 1–4 | Doc: used for file exchange **and as the CardDAV resource body**. |
| 8 | `VCardContact = Omit<Contact, 'id'\|'ownerId'\|'groupIds'\|'source'\|'updatedAt'>` — the transferable subset. |
| 10–24 | `escape`/`unescape` — the vCard text-value escaping: `\` `;` `,` and newline, applied/reversed in mirrored order (escape backslash first, unescape it last — the classic ordering bug avoided). |
| 26–37 | `exportVCard(c)` — emits `BEGIN:VCARD`/`VERSION:3.0`, `N:last;first;;;`, `FN:`, optional `ORG:`/`TITLE:`, one `EMAIL;TYPE=<TYPE>:` per email, one `TEL;TYPE=<TYPE>:` per phone, optional `NOTE:`, `END:VCARD`; **CRLF-joined** (36) per the spec. Email/phone values are not escaped (addresses can't contain the escapables). |
| 39–103 | `parseVCard(text)` — **unfolds** folded lines first (`text.replace(/\r\n[ \t]/g, '')`, 40), splits on newlines, then per line: split at the first `:` (49–52), split the left side into property name + params, extract a `TYPE=` param case-insensitively (53–57). Handled properties: `N` (last;first — 60–65), `FN` (only if `N` gave nothing; first token = firstName, rest = lastName — 66–72), `ORG`, `TITLE`, `EMAIL` (type param defaulting `'other'` — 79–84), `TEL` (85–90), `NOTE` (91–93); everything else ignored (94–95). A card with no name **and** no email throws `ValidationError('vCard has no usable name or email')` (99–101). |
| 105–121 | `exportCsv(contacts)` — header `First Name,Last Name,Org,Title,Email,Phone`; one row per contact using the *first* email/phone only; fields containing commas are double-quoted with `""` escaping (117); newline-joined. |

### `src/domain/dedupe.ts` — duplicates + merge (SYS-CON-007)

| Lines | What |
| --- | --- |
| 7–13 | `isDuplicate(a, b)` — true when they **share any email address** (case-insensitive; only when `a` has emails at all — 8–9) **or** have the identical non-empty full name (case-insensitive trim — 10–12). |
| 15–37 | `uniqueEmails` (keyed on lower-cased address) and `uniquePhones` (keyed on the number normalized to `[^\d+]` stripped — so `+1 (555) 123` and `+1555123` dedupe) — both keep first occurrence. |
| 43–56 | `merge(a, b)` — **`a` is the base** (spread first, keeps `a`'s id/owner/source): scalars keep `a`'s value unless empty/undefined (`firstName: a.firstName \|\| b.firstName`, `org: a.org ?? b.org`, …), `notes` are concatenated with `\n` (50), emails/phones are the deduped **union** (51–52), `groupIds` a Set-union (53), `updatedAt` the later of the two (54). "No field loss" is the contract. |

### `src/domain/autocomplete.ts` — ranked suggestions (SYS-CON-003)

| Lines | What |
| --- | --- |
| 7–20 | `Suggestion { email, name, source: 'recent'\|'personal'\|'gal', score }`; `AutocompleteInputs { query, personal: Contact[], gal: Contact[], recent: string[] }` (recent = most-recent first). |
| 22 | `SOURCE_WEIGHT = { recent: 100, personal: 50, gal: 25 }`. |
| 24–50 | `autocomplete(inputs, limit = 10)` — a `consider(email, name, source, rankBonus)` closure: skips empties (35); filters on the query appearing in `"name email"` lower-cased (36–37); **+20 prefix bonus** when email or name *starts with* the query (37); score = source weight + rankBonus + prefix bonus (38); **dedupe by lower-cased email keeping the highest score** (39–42). Feeds: recent addresses with a **recency bonus `max(0, 20 - index)`** (45), then personal and GAL contacts via `primaryEmail`/`displayName` with no rank bonus (46–47). Result: score-descending, sliced to `limit` (49). Max scores: recent ≤140, personal ≤70, gal ≤45 — a recent address always beats everything else. |

### `src/application/contacts-service.ts` — `ContactsService`

| Lines | What |
| --- | --- |
| 14–25 | `GalFieldVisibility { showEmail, showPhone, showTitle }`; `ContactsPolicy { galVisibility (SYS-CON-002), autoCollectAllowed (SYS-CON-008) }`. |
| 27–33 | `ContactsDeps { repo, directory, clock, ids, policy }`. |
| 35–44 | `CreateContactInput` — everything optional except `ownerId`. |
| 50–70 | `create(input)` — requires a name **or** at least one email (`ValidationError('a contact needs a name or an email')`, 51–53); fills defaults (empty strings/arrays), `source: 'personal'`, `groupIds: []`, `updatedAt` from the clock, id `ids.next('con')`. |
| 72–87 | `update(id, patch)` — `requirePersonal` then per-field `patch.x ?? existing.x` merge, fresh `updatedAt`. (`??` means a field cannot be *cleared* to undefined via update — only replaced.) |
| 89–92 | `remove(id)` — `requirePersonal` then delete. |
| 95–98 | `search(ownerId, query)` — owner's contacts filtered by `matchesQuery` (SYS-CON-001). |
| 101–105 | `createGroup(ownerId, name)` — id `ids.next('grp')` (SYS-CON-004). |
| 107–112 | `addToGroup(contactId, groupId)` — `requirePersonal`; **pushes onto `contact.groupIds` in place** (109) then `put`s — the one mutation in the service (works because the in-memory repo stores by reference; a copying repo would still be correct since the mutated object is re-put). Not idempotent-hostile: the `includes` guard prevents duplicates. |
| 114–120 | `groupRecipients(ownerId, groupId)` — the group's members' **primary emails**, contacts without an email silently skipped (the "group as send-to list"). |
| 123–126 | `importVCard(ownerId, vcard)` — `parseVCard` then `create` (so the name-or-email rule re-applies). |
| 128–131 | `exportVCard(id)` — `requirePersonal` then export (**GAL entries cannot be exported**). |
| 133–136 | `exportAllCsv(ownerId)` — all owner contacts through `exportCsv`. |
| 139–156 | `refreshGal(ownerId)` — **synthesizes** GAL contacts from `directory.list()` on every call: id `gal:<email>`, `source:'gal'`, and the policy's field visibility applied — `title` only when `showTitle`, `emails` only when `showEmail`, `phones` only when `showPhone` and a phone exists (146–150). **Nothing is persisted** — the GAL is a projection (see §8). |
| 159–163 | `autocomplete(ownerId, query, recent)` — personal from the repo + `refreshGal` + caller-supplied recents into the domain `autocomplete`. |
| 166–181 | `autoCollect(ownerId, email, name?)` — policy gate first (`autoCollectAllowed` else `null`, 167); **idempotent**: if any existing contact already has the email (case-insensitive) → `null` (168–173); otherwise splits the display name (or the address's local part) into first/rest and `create`s with the address typed `'other'` (174–180). |
| 184–193 | `findDuplicates(ownerId)` — **O(n²)** pairwise `isDuplicate` over the owner's contacts, returning candidate pairs. |
| 195–202 | `mergeContacts(keepId, mergeId)` — both must be personal; `merge(keep, drop)`, put the merged, remove the dropped. |
| 204–211 | `requirePersonal(id)` — `NotFoundError` when missing; **`PermissionDeniedError('GAL contacts are read-only')`** when `source === 'gal'` — the write-guard for every mutating path (update/remove/addToGroup/exportVCard/merge). |

### `src/ports/outbound/ports.ts`

| Lines | What |
| --- | --- |
| 3–9 | `Clock`, `IdGenerator` (prefix required here, unlike shared-mailbox's optional). |
| 11–19 | `ContactsRepo { put, get, remove, byOwner, putGroup, groupsByOwner }`. |
| 21–33 | `DirectoryEntry { email, firstName, lastName, org?, title?, phone? }`; `DirectoryPort { list() }` — the GAL source (SYS-CON-002). |

### `src/adapters/outbound/in-memory.ts`

| Lines | What |
| --- | --- |
| 10–14 | `SystemClock`. |
| 16–23 | `SequentialIds` — per-prefix counters (`con-1`, `grp-1`). Safe only because nothing persists (contrast `services/external-mailbox/src/adapters/outbound/system.ts:10-13`). |
| 25–47 | `InMemoryContactsRepo` — two `Map`s; `byOwner`/`groupsByOwner` filter by owner. **No `structuredClone`** (unlike shared-mailbox's repo) — stored objects are shared by reference. |
| 49–57 | `InMemoryDirectory` — a settable `DirectoryEntry[]`; `set(entries)` is how webmail's seed installs the org directory. |

### `src/index.ts`

| Lines | What |
| --- | --- |
| 1–18 | Barrel: all four domain modules, service, port types, four adapters. |
| 32–35 | `DEFAULT_POLICY` — all GAL fields visible, `autoCollectAllowed: true`. |
| 37–52 | `createContacts(overrides?)` — wires in-memory repo/directory + `SystemClock` + `SequentialIds` + `DEFAULT_POLICY`, honouring overrides; returns `{ service, repo, directory }` (directory exposed so the composition root can `set` the GAL). |

---

## 2. Domain model

### `Contact` (contact.ts:15-29)

| Field | Type | Invariants |
| --- | --- | --- |
| `id` | string | `con-N` (personal) or `gal:<email>` (synthesized) |
| `ownerId` | string | all queries owner-scoped |
| `firstName`/`lastName` | string | may be empty, but create requires name-or-email (service:51-53) |
| `org?`, `title?`, `notes?` | string | title/phone/email visibility policy-stripped on GAL entries |
| `emails` | `ContactEmail[]` | `emails[0]` is the "primary" everywhere (autocomplete, groups, CSV) |
| `phones` | `ContactPhone[]` | dedupe key strips to digits+`+` |
| `groupIds` | string[] | Set-union on merge |
| `source` | `'personal' \| 'gal'` | **gal ⇒ read-only** — every mutator passes `requirePersonal` (service:204-211) |
| `updatedAt` | Date | clock-stamped on create/update; max() on merge |

### vCard shape (vcard.ts)

`VCardContact` = the contact minus identity/ownership/grouping/source/timestamps (vcard.ts:8). Export emits VERSION:3.0 with `N`, `FN`, `ORG`, `TITLE`, `EMAIL;TYPE=`, `TEL;TYPE=`, `NOTE`, CRLF line endings (26–37). Parse unfolds continuations, honours `TYPE=` params (defaulting `other`), prefers `N` over `FN`, and rejects cards with neither name nor email (39–103). Round-trip is lossless for the exported fields (test contacts.test.ts:45-63).

### Dedupe/merge invariants (dedupe.ts)

- Duplicate ⇔ shared email (case-insensitive) ∨ identical non-empty full name (7–13).
- Merge keeps `a` as base (id/owner/source), fills empty scalars from `b`, concatenates notes, unions emails (by address) / phones (by normalized number) / groupIds, keeps the newer `updatedAt` (43–56). **Nothing from either contact is dropped** except exact-duplicate list entries.

### Autocomplete scoring (autocomplete.ts)

| Component | Value |
| --- | --- |
| Source weight | recent 100 / personal 50 / gal 25 (line 22) |
| Recency bonus (recent only) | `max(0, 20 - index)` (line 45) |
| Prefix bonus | +20 when name or email starts with the query (line 37) |
| Dedupe | by lower-cased email, highest score wins (39–42) |
| Cut | score-desc, top `limit` (default 10) (line 49) |

---

## 3. Application logic

- **CRUD + guard**: every mutating path funnels through `requirePersonal` (service:204-211), making the GAL structurally read-only rather than UI-only. `update` uses `??` merging (never clears), `create` enforces name-or-email.
- **Groups as send-to lists** (SYS-CON-004): `groupRecipients` resolves members' primary emails (service:114-120); contacts without an email drop out silently.
- **Import/export** (SYS-CON-005/006): `importVCard` re-validates through `create`; `exportVCard` is personal-only; `exportAllCsv` flattens to first email/phone.
- **GAL** (SYS-CON-002): `refreshGal` is a pure projection of `DirectoryPort.list()` with per-field policy stripping, rebuilt on **every** call (service:139-156) — no persistence, no caching; `id = gal:<email>` keeps ids stable across rebuilds.
- **Autocomplete** (SYS-CON-003): `service.autocomplete` composes repo + GAL + caller-provided recents (service:159-163); ranking is entirely in the domain function. The *recents* come from the caller — webmail derives them from Sent mail (see §6).
- **Auto-collect** (SYS-CON-008): policy-gated, idempotent by known email; names default from the address local part (service:166-181).
- **Dedupe/merge** (SYS-CON-007): `findDuplicates` is O(n²) pairwise (service:184-193) — fine at address-book scale; `mergeContacts` is keep/drop with the lossless domain merge (service:195-202).

## 4. Ports & adapters

| Port (ports.ts) | Adapter shipped | Notes |
| --- | --- | --- |
| `ContactsRepo` (11-19) | `InMemoryContactsRepo` (in-memory.ts:25-47) | no durable adapter exists |
| `DirectoryPort` (31-33) | `InMemoryDirectory` (in-memory.ts:49-57) | webmail seeds it with 2 demo entries; a real deployment would adapt identity-directory |
| `Clock` (3-5) | `SystemClock` | — |
| `IdGenerator` (7-9) | `SequentialIds` | safe only while in-memory |

Inbound: none — webmail server actions/pages call `ContactsService` directly.

## 5. Persistence ("DB") schema

**None. This service is in-memory only.** `InMemoryContactsRepo` holds two `Map`s (in-memory.ts:26-27); restarts lose all personal contacts and groups. The GAL is never stored at all — it is re-synthesized from the directory port per call (service:139-156). Webmail wires `createContacts()` with zero overrides (`apps/webmail/lib/platform.ts:359`) and re-seeds on boot: directory entries `ada@partner.com` (Ada Byron, Partner Co, CEO) and `sam@acme.com` (Sam Rivera, Acme, PM), plus one personal contact Grace Hopper `grace@navy.mil` (`platform.ts:778-794`). Durability would be a new `ContactsRepo` adapter at the composition root; UUID ids (à la external-mailbox `RandomIds`) would have to come with it.

## 6. UI flow (apps/webmail)

- **`app/mail/contacts/page.tsx`** — the Contacts page (`force-dynamic`). Server-side: `platform.contacts.search(platform.owner, q)` for the Personal column and `platform.contacts.refreshGal(platform.owner)` — filtered client-side-of-the-service on name/org because `matchesQuery` isn't applied to GAL rows (17-24) — for the Directory (GAL) column. A GET form (`?q=`) drives search (31-46); two `ContactList` sections render avatar/name/org/primary-email rows with `personal`/`gal` badges (48-108). **Read-only page**: no create/edit/delete/merge/import/export UI exists yet.
- **Composer recipient autocomplete** — the flagship consumer of SYS-CON-003:
  - `lib/mail-actions.ts:197-226` — server action `suggestRecipients(rawQuery)`: derives `recent` as the deduped recipients of the user's Sent messages (first 20, 210-214), calls `platform.contacts.autocomplete(platform.owner, query, recent)` (215), then **re-enriches display names from `platform.directory`** so recent-only bare addresses still show a real name (216-225); returns `{ name, email, source }` (score dropped at the boundary).
  - `components/recipient-field.tsx` — the tokenized To/Cc/Bcc field: committed recipients become removable chips mirrored into a hidden comma-joined input (170-171); typing debounces 140 ms then calls `suggestRecipients`, filtering already-chosen emails (48-69); a "Select a person" ARIA combobox/listbox (146-216) with ArrowUp/Down + Enter selection, comma/semicolon commit, Escape closing only the list (not the composer), Backspace-on-empty removing the last chip (102-124); the render-time `submittedEmails` derivation (84-90) guarantees a typed-but-uncommitted valid address still submits when Send is clicked mid-blur.
- **Auto-collect / dedupe / merge / vCard**: **no webmail surface calls** `autoCollect`, `findDuplicates`, `mergeContacts`, `importVCard`, `exportVCard`, or `exportAllCsv` — service + tests only (see §8).

## 7. Tests & enforced invariants

`tests/unit/contacts.test.ts` (150 lines, vitest; `baseContact` fixture = Ada Lovelace, `ada@acme.com`):

| Block | Enforces |
| --- | --- |
| CRUD + search (29-43) | create + cross-field search hits on org (`navy`) and email prefix (`grace@navy`), misses on `nobody` (SYS-CON-001). |
| vCard round-trip (45-63) | export contains `VERSION:3.0`; re-import preserves firstName, org (comma-escaped `Analytical Engine, Inc`), email, phone (SYS-CON-005/006). |
| dedupe + merge (65-83) | shared email ⇒ duplicate; merge keeps `b`'s org, unions to 2 emails + 2 phones — no field loss (SYS-CON-007). |
| GAL + autocomplete (85-111) | `refreshGal` hides phone and title when policy says so, keeps email; a recent recipient outranks a GAL match for the same query (SYS-CON-002/003). |
| groups (113-132) | two members added to "Team"; `groupRecipients` returns both primary addresses (SYS-CON-004). |
| auto-collect (134-150) | policy-off ⇒ null; policy-on creates with the address; second collect of the same address is a no-op (idempotence) (SYS-CON-008). |

Untested: `update`/`remove`/`requirePersonal`'s GAL guard, `exportAllCsv`, `findDuplicates` pairing, `importVCard`'s ValidationError path, vCard line unfolding.

## 8. Risks / gaps

1. **Dedupe/merge UI absent** — `findDuplicates`/`mergeContacts` (service:184-202) have no page, action, or button anywhere in `apps/webmail`; SYS-CON-007 is implemented and tested but unreachable by a user. Same for vCard/CSV import-export (SYS-CON-005/006) and `autoCollect` (SYS-CON-008) — the send path never calls auto-collect, so "recent" ranking is doing that job indirectly via Sent-mail scraping (`mail-actions.ts:210-214`).
2. **GAL synthesized, not persisted** — `refreshGal` rebuilds from `DirectoryPort.list()` on every call including inside every autocomplete keystroke (service:161); fine against the in-memory directory, but a real LDAP/identity adapter would need caching. GAL ids (`gal:<email>`) also collide with nothing only by convention.
3. **In-memory only** — contacts and groups vanish on restart (§5); `SequentialIds` would collide the moment a durable repo appears without also swapping in UUIDs (the external-mailbox `RandomIds` comment is the warning label).
4. **Contacts page search doesn't reuse `matchesQuery` for GAL** — the page filters GAL rows on name/org only (page.tsx:21-24), so a GAL search by email misses even though personal search hits.
5. **`addToGroup` mutates in place** (service:109) — the lone deviation from the codebase's immutability rule; benign with the reference-storing in-memory repo but a latent surprise for a copying repo.
6. **`update` cannot clear a field** — `??` merging (service:74-86) means passing `undefined` keeps the old value and there is no way to remove an org/title/notes once set, short of merge gymnastics.
7. **Group lifecycle is minimal** — no rename/delete for groups, no `removeFromGroup`; `groupsByOwner` exists on the port but the service never exposes it.
8. **O(n²) `findDuplicates`** (service:187-192) — acceptable for personal address books, quadratic if ever pointed at a large org import.
