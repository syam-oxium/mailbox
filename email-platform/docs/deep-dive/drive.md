# drive — Deep Dive

> Google Drive-style file storage (SYS-DRV): per-user folders and files whose bytes are accounted
> per **organisation** against one fixed pool of server disk (`STORAGE_POOL_BYTES`, default 50 GB)
> divided between the organisations — equal shares unless the admin pins a per-org quota. Every
> upload passes **three admission gates in order**: real volume free space (statfs reserve), the
> pool total, then the org's share. Trash uses root-marking semantics (only the trashed root
> carries `trashedAt`; descendants become unreachable but keep counting until deleted forever).
> Surfaces: webmail `/mail/drive` (browse/upload/trash) and admin console `/storage` (pool +
> per-org meters, quota pinning). Root: `services/drive/`. System ID in code:
> `drive-service.ts:92`.

All paths below are relative to `/Users/syamraju/Projects/Mailbox/email-platform/services/drive/` unless absolute.

---

## 1. Source map

```
src/
├── domain/
│   ├── node.ts           (65 lines)  DriveNode entity, name validation, listing order
│   ├── quota.ts          (85)        pool constants, quota errors, computeOrgQuotas, formatBytes
│   └── search.ts         (285)       query parsing (operators), matching, relevance scoring
├── application/
│   └── drive-service.ts  (576)       browse / search / create / organise / trash / download / quota+admin
├── ports/outbound/
│   └── ports.ts          (62)        DriveRepo, DriveBlobStore, QuotaOverrideStore, DiskMonitor, OrgDirectory
├── adapters/outbound/
│   ├── file-store.ts     (115)       drive-nodes.json + quota-overrides.json JsonKeyedStores
│   ├── file-blob-store.ts (72)       driveblob_<id>.bin + <id>.json sidecars
│   ├── statfs-disk.ts    (29)        real free-space probe via statfs(2)
│   └── in-memory.ts      (110)       test/demo adapters + SingleOrgDirectory
└── index.ts              (87)        barrel + quotaPolicyFromEnv() + createDrive()
tests/unit/
├── drive-service.test.ts (343)       listing, org scoping, gates, trash, admin overview
├── drive-search.test.ts  (154)       search: paths, scoping, trash split, ranking, limits
├── search.test.ts        (146)       query parsing, categories, matching, scoring
├── quota.test.ts         (69)        computeOrgQuotas edge cases + formatBytes
└── adapters.test.ts      (78)        file stores round-trips, traversal ids, statfs probe
```

### `src/domain/node.ts`

- Module doc (`node.ts:3-10`): one entry per folder or file; **bytes live in the DriveBlobStore, never on the node**; a node is owned by exactly one user and accounted against exactly one org ("the org the owner's mail domain belongs to, resolved at creation"); `parentId: null` = the root of the owner's Drive; **"Trashing marks only the trash ROOT — descendants stay attached and become unreachable through live listings; their bytes still count against the org quota until the subtree is deleted forever."** Pure — no IO.
- **`DriveNode`** (`:14-34`) — see §2 table. `trashedAt` doc (`:32`): "Set on the trash ROOT only; null for live nodes (including descendants of a trashed folder)."
- **`normalizeNodeName`** (`:42-54`): trim; reject empty (`:44`), > 255 chars (`MAX_NODE_NAME_LENGTH`, `:36,45-47`), the reserved `.`/`..` (`:48`), and **any `/`, `\`, or control character** (`:49-52`) — "so a name can never influence a filesystem path."
- `isLive` (`:57-59`): `trashedAt === null`. `compareNodes` (`:62-65`): **folders first, then case-insensitive by name** — "the listing order of every Drive view."

### `src/domain/quota.ts`

- Module doc (`quota.ts:3-8`): one fixed pool divided between the deployment's organisations; equal shares unless pinned; "Pure math here — no IO, no stores."
- Constants: **`DEFAULT_POOL_BYTES = 50 GiB`** (`:11`), **`DEFAULT_DISK_RESERVE_BYTES = 2 GiB`** (`:18`) — "uploads are rejected once the underlying volume's free space would drop below this, so Drive can never fill the server (mail, chat and document stores keep breathing room)."
- Typed errors, each with a stable `DomainError` code (`:21-39`): `QuotaExceededError` → `DRIVE_QUOTA_EXCEEDED` (org share), `StoragePoolExhaustedError` → `DRIVE_POOL_EXHAUSTED` (whole pool), `InsufficientDiskSpaceError` → `DRIVE_DISK_FULL` (real volume). The webmail upload route maps exactly these three codes to HTTP 507 (§6).
- `QuotaPolicy {poolBytes, diskReserveBytes}` (`:41-46`).
- **`computeOrgQuotas(poolBytes, orgIds, overrides)`** (`:53-75`): explicit overrides win, **capped at the pool size** (`:63-65`); orgs without an override split the remainder equally, **floored so summed quotas never exceed the pool** (`:71-73`); negative/non-finite overrides and **overrides for unknown org ids are ignored** (`:63,51`); remainder can be 0 when pins exhaust the pool (`:71`).
- `formatBytes` (`:78-85`): human-scale byte counts for meters and error strings ("47.1 KB", "25 GB"); 1024-based (`log2/10`, `:81`). Imported directly by both apps' UI (§6).

### `src/domain/search.ts`

- Module doc (`search.ts:5-13`): Drive stores opaque blobs — **there is no content index**, so free text matches the NAME (and its extension) and everything else narrows through operators. Pure: parsing, matching and ranking; the service walks the tree.
- **`parseDriveQuery`** (`:86-102`): whitespace tokens with `"quoted phrases"` kept whole (`tokenize`, `:265-276`); `key:value` tokens go through `applyOperator` (`:105-155`) — `type:` (`file`/`folder` or a `DriveCategory`), `ext:`, `in:trash`/`in:drive`, `after:`/`before:` (`YYYY-MM-DD`), `larger:`/`smaller:` (1024-based `parseSize`, `:158-165`). **An unknown or malformed operator degrades to free text rather than erroring** — "a search box must never reject what someone typed" (`:88-90,100`).
- **`isEmptyQuery`** (`:69-81`): a query with no terms and no filters would match the whole Drive; callers prompt instead.
- **`categoryOf`** (`:175-187`): content type first, then extension (`categoryFromExtension`, `:189-205`) — the same families the UI's type chips and row icons use.
- **`matchesDriveQuery`** (`:211-231`): trash membership (decided by the caller, since only trash roots carry `trashedAt`), then kind / category / extension / date / size, then **every free-text term must appear in the name** (AND).
- **`scoreDriveMatch`** (`:238-251`): exact name (or name-without-extension) 100 > prefix 60 > word start 40 (`wordStarts`, `:259-268`) > buried match 20, averaged over the terms. **Filter-only queries score 0** and the service falls back to recency.

### `src/application/drive-service.ts`

- Shapes: `DriveActor {email}` (`drive-service.ts:27-29`), `DriveDeps` (`:31-40` — repo, blobs, overrides, disk, orgs, clock, ids, policy), `DriveUpload` (`:42-46`), `FolderListing {folder, entries, breadcrumb}` (`:53-59`), `DriveUsage` (`:61-66`), `OrgStorageRow` (`:68-76` — incl. `overrideBytes: number | null`), `StorageOverview` (`:78-84`).
- Class doc (`:91-98`): the three gates in order, trash-keeps-counting, and **"Cross-owner access always reads as 'not found' so ids never leak existence."**
- **Browsing** — `listFolder` (`:104-110`): resolves the folder through `ownedLiveFolder` (null = root), filters the owner's nodes to `parentId === folderId && isLive`, sorts with `compareNodes`, builds the breadcrumb. `listTrash` (`:112-117`): `trashedAt !== null`, newest-trashed first.
- **Search** — `search` (`:171-212`): parses the query, **one `listByOwner` scan** feeds both matching and the ancestor walk (`ancestorsOf`, `:544-556`) — reachability (is any ancestor trashed?) and each hit's "Location" path both need the tree. Scope folder validated through `ownedLiveFolder` first so a foreign id 404s instead of silently searching everything (`:181`); results sorted **relevance → newest → `compareNodes`** (`:200-206`), capped at `DEFAULT_SEARCH_LIMIT` 100 (`searchLimit`, `:558-562`; max 500) with the true `total` and a `truncated` flag returned alongside.
- **Creating** — `createFolder` (`:121-143`): validates the parent (live, owned, a folder), `orgId` resolved from the owner's email **at creation time** (`:131`), `sizeBytes: 0`. **`upload`** (`:145-179`): parent check → `normalizeNodeName(filename)` → **empty files rejected** (`:153`) → org resolution → **`ensureCapacity(orgId, byteLength)`** (`:156`) → `blobs.put` (`:158-161`) → node persisted with `sizeBytes: stored.size` + `blobId` (`:163-177`).
- **Organising** — `rename` (`:183-192`, re-validates the name). **`move`** (`:194-219`): rejects `newParentId === node.id` (`:197`); target must be an owned live folder; then **walks UP from the target through the owner's node map — landing anywhere under the moved folder is a cycle** (`:200-211`, seen-set guarded).
- **Trash** — `trash` (`:223-230`): idempotent (`:225` — already-trashed returns unchanged); stamps `trashedAt` on the root only. `restore` (`:232-250`): only trashed items (`:235`); **if the containing folder was itself trashed or deleted, restores to the Drive root** (`:236-241`). `deleteForever` (`:252-259`): **only items in the trash** (`:255-257`) → `deleteSubtree`. `emptyTrash` (`:261-266`): every trashed root of the owner; returns the count.
- **`download`** (`:270-283`): files only (`:272-274`); blob fetched by `blobId`; missing bytes → `NotFoundError` (`:276`); **"Serve under the node's CURRENT name so renames are reflected in downloads"** (`:277-282`; contentType prefers the node's copy).
- **Quota + admin** — `usage` (`:287-297`): the actor's org's `{usedBytes, quotaBytes, poolBytes}` for the webmail meter. **`storageOverview`** (`:299-328`): orgs × usage × overrides × live `disk.freeBytes()` in one parallel read; **"Orgs that only exist in stored nodes (e.g. since deleted in admin) still occupy the pool"** (`:308-309`) — the id union keeps their rows visible; rows sorted by name (`:320`). **`setOrgQuota`** (`:330-342`): null clears the pin; else must be a non-negative integer (`:331-334`) **and ≤ the pool** (`:335-339`).
- **`ensureCapacity`** (`:350-373`) — the three gates, doc: "cheapest-to-recover first: real disk head-room (the server must never fill, whatever the ledgers say), then the shared pool, then the org's own share." Gate 1 (`:351-356`): `free - incoming < diskReserveBytes` → `InsufficientDiskSpaceError`; **skipped when the monitor reports `null`**. Gate 2 (`:357-363`): deployment-wide `usedBytes + incoming > poolBytes` → `StoragePoolExhaustedError`. Gate 3 (`:364-372`): org `used + incoming > quota` → `QuotaExceededError` with a formatted, user-facing message ("Empty the trash or ask your administrator for a larger share").
- Internals: `quotasFor` (`:376-383` — quota map over the **union** of directory-listed orgs and any ids that hold bytes); **`ownedNode`** (`:386-390` — missing *and* cross-owner both throw `NotFoundError('Item not found.')`); `ownedLiveFolder` (`:392-397` — non-folder → `ValidationError`, trashed → `NotFoundError`); **`deleteSubtree`** (`:399-417` — BFS from the root over a `childrenOf` index, then per node: **blob delete first, then record delete** `:413-416`); `ownerOf` (`:420-422`, trim + lowercase); `usageByOrg` (`:424-435` — **files only**; folders weigh nothing); `breadcrumbFor` (`:437-449`, seen-set cut).

### `src/ports/outbound/ports.ts`

- `Clock`/`IdGenerator` (`ports.ts:3-9`). **`DriveRepo`** (`:11-19`): save/get/`listByOwner` (live **and** trashed)/`all()` ("Every node across the deployment … — quota accounting reads this", `:16`)/delete. `StoredDriveBlob` (`:21-25`), **`DriveBlobStore`** (`:28-35`, "keyed by server-minted opaque ids (`driveblob_…`)"). **`QuotaOverrideStore`** (`:38-42`): `all()` + `set(orgId, bytes | null)` — "null clears the override (back to the equal split)." **`DiskMonitor`** (`:45-47`): `freeBytes(): number | null` — "null when it cannot be determined."
- **`OrgDirectory`** (`:54-62`) — the anti-corruption port: "services never import each other — the app layer adapts identity-directory onto this": `orgIdForEmail` + `listOrgs`.

### `src/adapters/outbound/file-store.ts`

- `JsonKeyedStore<T>` (`file-store.ts:12-70`) — the platform-standard mtime-aware, atomic (temp+rename 0600, serialized `writeChain`) keyed store; doc (`:6-11`): "Mirrors the tasks/documents/e-stamping services' JsonKeyedStore, **plus `remove` (trash emptying needs it)**." Cross-process sharing rationale in the same doc: mtime reload "is what lets the admin console and webmail share these files live across processes."
- `FileDriveRepo` (`:73-94`): `<dir>/drive-nodes.json` keyed by node id (`:76`); `listByOwner` lower-cases and filters in memory (`:84-87`).
- `FileQuotaOverrideStore` (`:102-115`): `<dir>/quota-overrides.json` keyed by org id (`:105`), rows `{orgId, quotaBytes}`; `set(…, null)` removes the row (`:111-114`).

### `src/adapters/outbound/file-blob-store.ts`

- `BLOB_ID = /^driveblob_[A-Za-z0-9_-]+$/` (`file-blob-store.ts:7`) — get/delete short-circuit on any non-matching id **before** touching the filesystem (`:48,67`), so traversal is impossible (test §7).
- `put` (`:22-45`): `driveblob_` + 18 random bytes base64url (`:26`); bytes at `<id>.bin`, `{contentType, filename≤255}` sidecar at `<id>.json`, both atomic temp+rename 0600 (`:32-39`); returns `{id, size, sha256}`. `get` (`:47-64`, ENOENT → null), `delete` (`:66-71`, force-rm both files).

### `src/adapters/outbound/statfs-disk.ts`

- `StatfsDiskMonitor` (`statfs-disk.ts:12-29`) — the gate-1 truth source: `fs.statfs(path)` → `bavail × bsize` (`:19-20`). Doc (`:5-11`): "quotas are ledger math, but this reads the disk itself." **The probed path may not exist yet on first boot, so it walks up to the nearest existing ancestor** (≤ 20 levels, `:17-26`); if nothing can be probed it reports `null` "and the admission check skips the disk gate rather than failing every upload."

### `src/adapters/outbound/in-memory.ts`

- `SystemClock` (`in-memory.ts:15-19`), `RandomIds` (`:21-26`, "never SequentialIds for a durable store"), `SequentialIds` (`:28-36`, tests only).
- `InMemoryDriveRepo` (`:38-56`), `InMemoryDriveBlobStore` (`:58-74`, 16-byte ids), `InMemoryQuotaOverrideStore` (`:76-85`).
- `FixedDiskMonitor` (`:87-93`): fixed reading; **default `null` = unknown, so the disk gate is skipped**.
- `SingleOrgDirectory` (`:95-110`): demo/local — every email maps to `org-default`; "Production adapts the identity-directory service onto the OrgDirectory port instead."

### `src/index.ts`

- Barrel (`index.ts:1-37`): domain, service types, port types, all adapters.
- **`quotaPolicyFromEnv`** (`:60-69`): `STORAGE_POOL_BYTES` (default 50 GB) + `STORAGE_DISK_RESERVE_BYTES` (default 2 GB); **invalid/non-positive values fall back to the defaults** (`:62-64`).
- `createDrive(overrides)` (`:71-87`): in-memory defaults for tests/demo; "production overrides repo, blobs, overrides, disk, orgs." Policy defaults to `quotaPolicyFromEnv(process.env)` (`:84`).

---

## 2. Domain model

### DriveNode (`src/domain/node.ts:14-34`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `drv-<uuid>` (`RandomIds` in production) |
| `orgId` | string | org the bytes are accounted against — resolved from the owner's mail domain **at creation** |
| `ownerEmail` | string | lower-cased; "Drive is per-user; only the owner sees the node" |
| `parentId` | string \| null | containing folder; `null` = the owner's Drive root |
| `kind` | `folder \| file` | |
| `name` | string | ≤255, no `/` `\` control chars, not `.`/`..` (`normalizeNodeName`) |
| `contentType?` | string | files only |
| `sizeBytes` | number | file byte size; **0 for folders** |
| `blobId?` | string | files only: key into the DriveBlobStore |
| `createdAt` / `updatedAt` | ISO | |
| `trashedAt` | string \| null | **set on the trash ROOT only**; descendants of a trashed folder stay `null` |

**Invariants:** names can never influence a filesystem path (`node.ts:42-54`); bytes never live on the node (blob store only, `:4-5`); a node belongs to exactly one owner and one org (`:5-7`); cross-owner reads are indistinguishable from non-existence (`drive-service.ts:386-390`); every listing is folders-first, case-insensitive (`node.ts:62-65`); trashed bytes keep counting against the org until deleted forever (`:7-9`, tested §7); only trashed items can be deleted forever (`drive-service.ts:255-257`).

### Quota math (`src/domain/quota.ts`)

`computeOrgQuotas(pool, orgIds, overrides)` (`quota.ts:53-75`):

| Case | Result |
|---|---|
| No overrides | pool ÷ N, floored (`:71-73`) |
| Override pinned | that org gets `min(override, pool)` (`:63-65`); others split the remainder |
| Pins exhaust the pool | unpinned orgs get 0 — never negative (`:71`) |
| Override for unknown org id | ignored (`:51,63`) |
| Empty org list | empty map |

(Every row verified in `tests/unit/quota.test.ts:10-59`.) The three admission-gate errors carry stable codes — `DRIVE_DISK_FULL`, `DRIVE_POOL_EXHAUSTED`, `DRIVE_QUOTA_EXCEEDED` (`quota.ts:21-39`) — which the upload route translates to HTTP 507 (§6).

---

## 3. Application logic

**Upload (the three gates)** — `upload` (`drive-service.ts:145-179`) → `ensureCapacity` (`:350-373`), in order:

1. **Real disk** (`:351-356`): `statfs` free space minus the incoming bytes must stay above `diskReserveBytes` (default 2 GB) — "the server must never fill, whatever the ledgers say." Skipped only when free space is unknowable (`DiskMonitor` → `null`).
2. **Pool** (`:357-363`): sum of every org's file bytes + incoming ≤ `poolBytes` (default 50 GB). Overrides can promise more than the pool holds; this gate is what stops the promise being kept (tested: two 1000-byte pins over a 1000-byte pool, `drive-service.test.ts:161-167`).
3. **Org share** (`:364-372`): the org's used bytes + incoming ≤ its `computeOrgQuotas` share.

Only then are the bytes written (`blobs.put`) and the node persisted. Folders skip all three gates (they weigh 0 — `usageByOrg` counts files only, `:424-435`).

**Search** — `search` (`drive-service.ts:171-212`) is a full scan of the owner's nodes, not an index: Drive holds opaque blobs, so only names (plus stored metadata: type, extension, size, dates) are searchable. Three things fall out of the tree walk rather than the node itself — whether a hit is **in the trash** (only trash roots carry `trashedAt`, so a file inside a trashed folder is trashed without being marked), the **folder path** shown next to each hit, and **folder scoping** ("search inside this folder" = the folder appears in the hit's ancestor chain). Owner scoping is inherited from `listByOwner`, so search can no more leak a colleague's file than browsing can. An empty query returns nothing instead of the whole Drive (`isEmptyQuery`).

**Trash lifecycle** — `trash` stamps `trashedAt` on the root only (`:223-230`); live listings exclude it and nothing can browse *into* it (`ownedLiveFolder` treats a trashed folder as not-found, `:395`), so descendants become invisible without being touched. Bytes keep counting (Google Drive semantics — `drive-service.test.ts:187-196`). `restore` clears the mark, re-rooting when the parent has since been trashed/deleted (`:236-241`). `deleteForever`/`emptyTrash` BFS the subtree and delete blob-then-record per node (`:399-417`), which is what actually frees quota.

**Organising** — `move` refuses self and any target inside the moved folder's own subtree by walking up from the target (`:194-219`). `rename` re-validates the name; downloads always serve the **current** name (`:277-282`).

**Quota admin** — `storageOverview` (`:299-328`) joins the org directory, the full node ledger, the pinned overrides, and a **live statfs reading** into the admin `/storage` page's model, keeping ghost orgs (deleted in admin but still holding bytes) visible. `setOrgQuota` validates (integer ≥ 0, ≤ pool) and writes through the `QuotaOverrideStore` (`:330-342`).

**Consumption** — only the two apps drive this service: webmail pages/actions/API routes for the per-user surface, admin console for `storageOverview` + `setOrgQuota` (§6). Nothing else imports `@email-platform/drive`.

---

## 4. Ports & adapters

Hexagon: application ↔ `ports/outbound/ports.ts`; adapters `FileDriveRepo`, `FileQuotaOverrideStore`, `FileDriveBlobStore`, `StatfsDiskMonitor`, in-memory set, `SingleOrgDirectory`. The **`OrgDirectory`** port is the anti-corruption seam to identity-directory (`ports.ts:54-62`): both apps adapt `identity.service` onto it in their composition roots — `organizationForDomain(email domain)` for `orgIdForEmail` and `listOrganizations()` for `listOrgs`, each degrading to `org-default` / a single "Organisation" row when identity throws (webmail `apps/webmail/lib/platform.ts:586-602`; admin `apps/admin-console/lib/platform.ts:105-121`).

Production wiring (both apps, deliberately identical — "BOTH apps must resolve the same directory, like credentials.json", admin `platform.ts:101-104`):

- webmail `apps/webmail/lib/platform.ts:579-615`: imports (`:118-126`), `driveStoreDir = DRIVE_STORE_DIR || <IDENTITY_STORE_DIR>/drive` (`:603-604`), `createDrive({orgs, repo, blobs: <dir>/blobs, overrides, disk: new StatfsDiskMonitor(driveStoreDir)})` (`:605-615`); neither env set → in-memory demo stores. Exposed as `platform.drive` (`:637,712,743`).
- admin `apps/admin-console/lib/platform.ts:101-134`: same resolution (`:122-123`), same adapters (`:124-134`); exposed at `:60,167`.

**Client/server import boundary — drive is compliant.** The barrel (`index.ts`) exports the `node:fs`/`node:crypto` adapters, so client components must not import it. The webmail Drive view (a client component) imports `formatBytes` via the **subpath** `@email-platform/drive/domain/quota` (`apps/webmail/app/mail/drive/drive-view.tsx:24`), enabled by the package's `./*` export map (`package.json:6-9`) plus webmail's tsconfig paths entry (`apps/webmail/tsconfig.json:33-35`). The admin `/storage` page imports the barrel (`page.tsx:11`) but is a **server** component, so that's fine; its client half (`quota-form.tsx`) imports nothing from the service.

---

## 5. Persistence ("DB") schema

Under **`<DRIVE_STORE_DIR>`** (default `<IDENTITY_STORE_DIR>/drive` → `/data/drive` in compose, where `IDENTITY_STORE_DIR=/data`, `deploy/compose/docker-compose.yml:28`); in-memory when neither env is set. Compose sets none of `STORAGE_POOL_BYTES` / `STORAGE_DISK_RESERVE_BYTES` / `DRIVE_STORE_DIR`, so production runs the 50 GB / 2 GB defaults co-located on the `appdata` volume. JsonKeyedStore mechanics: atomic temp+rename, 0600, mtime reload, serialized writes (`file-store.ts:12-70`).

```
<DRIVE_STORE_DIR>/                    (/data/drive in prod)
├── drive-nodes.json                  FileDriveRepo (file-store.ts:76) — every DriveNode, live + trashed
├── quota-overrides.json              FileQuotaOverrideStore (file-store.ts:105) — admin-pinned org quotas
└── blobs/
    ├── driveblob_<18B-b64url>.bin    file bytes
    └── driveblob_<18B-b64url>.json   {"contentType","filename"} sidecar
```

- **`drive-nodes.json`** — array of `DriveNode`. Example (a file inside a folder, plus its trashed sibling):

```json
[
  { "id": "drv-6f1…", "orgId": "org-default", "ownerEmail": "priya@acme.com",
    "parentId": null, "kind": "folder", "name": "Reports", "sizeBytes": 0,
    "createdAt": "2026-08-17T10:00:00.000Z", "updatedAt": "2026-08-17T10:00:00.000Z",
    "trashedAt": null },
  { "id": "drv-9c4…", "orgId": "org-default", "ownerEmail": "priya@acme.com",
    "parentId": "drv-6f1…", "kind": "file", "name": "q3-plan.pdf",
    "contentType": "application/pdf", "sizeBytes": 48211, "blobId": "driveblob_Xk9…",
    "createdAt": "2026-08-17T10:05:00.000Z", "updatedAt": "2026-08-17T10:05:00.000Z",
    "trashedAt": null },
  { "id": "drv-b02…", "orgId": "org-default", "ownerEmail": "priya@acme.com",
    "parentId": null, "kind": "file", "name": "old-notes.txt",
    "contentType": "text/plain", "sizeBytes": 1204, "blobId": "driveblob_Ay3…",
    "createdAt": "2026-08-01T09:00:00.000Z", "updatedAt": "2026-08-16T18:30:00.000Z",
    "trashedAt": "2026-08-16T18:30:00.000Z" }
]
```

- **`quota-overrides.json`** — array of `{orgId, quotaBytes}` rows (`file-store.ts:96-99`):

```json
[ { "orgId": "org-acme", "quotaBytes": 32212254720 } ]
```

- **Blob files** — ids gated by the strict `driveblob_` regex before any filesystem access (`file-blob-store.ts:7,48,67`; traversal test `tests/unit/adapters.test.ts:64`).
- **Split single-writer coupling** (unusual — most stores have one writing process for *all* their files): webmail writes `drive-nodes.json` + `blobs/` (uploads, renames, trash); the **admin console writes only `quota-overrides.json`** (quota pins); each reads the other's file live via mtime reload. See data-stores.md §2.15/§4.

---

## 6. UI flow

### Webmail — `/mail/drive` (all under `apps/webmail/`)

- **Entry** — the "Drive" rail module (`components/app-rail.tsx:46`, `HardDrive` icon).
- **Pages** (all `force-dynamic`, resolving the signed-in user via `platform.owner` — session email with the demo fallback, `lib/platform.ts:751-753`): root `app/mail/drive/page.tsx:9-35`; search `search/page.tsx:37-99`; folder `folder/[id]/page.tsx:10-39` — **any listing error (foreign/unknown/trashed id) 404s via `notFound()`** ("no existence leak", `:14-19`); trash `trash/page.tsx:9-33`. Each loads the listing + `usage` + the move-dialog `folderOptions` in parallel.
- **`drive-vm.ts`** — the server→client boundary: `DriveEntryVM` strips owner/org/blob internals ("no owner/org/blob internals cross to the browser", `drive-vm.ts:4-13`); `folderOptions` (`:49-66`) flattens the live folder tree into "A / B / C" labels, seen-set-guarded; `loadUsage` (`:68-75`).
- **`drive-view.tsx`** (client, 477 lines) — one component for browse *and* trash, switched by `mode` (`:90-95`): org **storage meter** ("X of Y used — your organisation's share of the Z server pool", `:153-164`), breadcrumbs (`:178-213`), toolbar (New folder / Upload / Trash link, or Empty trash in trash mode, `:215-258`), folders-first table with per-row menus (Download / Rename / Move to… / Move to trash; Restore / Delete forever in trash, `:262-393`), name + move dialogs (`:395-474`). `formatWhen` uses a **fixed en-GB locale** — "a server/browser locale mismatch is a hydration error" (`:64-69`). Mutations go through server actions; **uploads POST `/api/drive/upload` per file, sequentially, stopping at the first failure and surfacing the server's exact quota message** (`:127-149`).
- **Search** — **`search/page.tsx`** (server): the whole search lives in the URL (`?q=…&type=…&when=…&in=<folderId>&trash=1`) "so a search can be shared, bookmarked and refreshed" (`:34-38`); unknown `type`/`when` values fall back to `any` (`:48-56`), a **stale or foreign `in=` id falls back to the whole Drive instead of 404ing the page** (`:58-69`), and `toServiceQuery` (`:24-31`) folds the chips into the service's own operator string — relative windows become an absolute `after:YYYY-MM-DD` computed **on the server** (`:17-22`).
- **`drive-search-filters.ts`** — the filter shape + option lists + `searchHref`, deliberately **not** a `'use client'` module: values imported from one become client references and the server page reads these lists itself (`:1-5`).
- **`drive-search-bar.tsx`** (client, 178) — the box shown on every Drive page: free text (raw operators welcome) plus a Filters menu for type / modified / where (My Drive · this folder · Trash); each change navigates to `searchHref(...)`. Rendered by `drive-view.tsx` above the storage meter.
- **`drive-search-view.tsx`** (client, 286) — results table: query highlighted in the name (`Highlight`), a **Location** column linking to the containing folder (stacked under the name on small screens), clearable filter chips, and row actions matched to where the hit was found — live items get Download / Open location / Move to trash, trashed items get Restore / Delete forever (**only on trash roots**; a descendant of a trashed folder carries no `trashedAt` and cannot be restored on its own).
- **`drive-formatting.ts`** — `iconFor` (via the domain's `categoryOf`) and the fixed-locale `formatWhen`, shared by the listing and the results table.
- **Server actions** (`app/mail/drive/actions.ts`) — one `run()` envelope (auth via `getActor()`, `DomainError` message pass-through, `:20-29`) around createFolder / rename / move / trash / restore / deleteForever / emptyTrash (`:31-88`); each revalidates `/mail/drive` + `/mail/drive/trash` + `/mail/drive/search` (`:12-16`).
- **`POST /api/drive/upload`** (`app/api/drive/upload/route.ts`) — an API route because server-action bodies are size-capped (doc `:8-14`). **100 MB per-file cap** (`:17`), rejected via Content-Length *before* `formData()` buffers ("Content-Length can be spoofed on chunked bodies, so the post-buffer cap below stays authoritative", `:29-34,46-48`); empty files 400 (`:45`); service errors: the three storage codes → **HTTP 507**, other `DomainError`s → 400, else 500 (`:60-67`) — "its DomainError messages are exactly what the user should read, so they pass through verbatim."
- **`GET /api/drive/<id>`** (`app/api/drive/[id]/route.ts`) — download. **"Always served as an attachment: Drive files are arbitrary user uploads, so rendering them inline on this origin would be an XSS surface"** (`:13-17`); RFC 5987 filename encoding (`:8-11`); `X-Content-Type-Options: nosniff` + `Cache-Control: private, no-store` (`:30-35`); every failure (incl. foreign ids) → 404 (`:37-39`).

### Admin console — `/storage` (all under `apps/admin-console/`)

- **Entry** — "Storage" nav item (`components/admin-nav.tsx:25`).
- **`app/(admin)/storage/page.tsx`** (server) — one `storageOverview()` call (`:32`) renders: the **Drive pool** card (used/total + meter), the **Server disk** card (live statfs free bytes; the low-disk warning trips below **2× the reserve** — "uploads stop `<reserve>` before full", `:33-34,75-86`), the **Organisations** card, then a per-org card list — usage meter, "Equal split" vs "Pinned · N GB" badge, file count, and the pin form (`:107-148`).
- **`quota-form.tsx`** (client) + **`actions.ts`** — the form speaks **GB** ("raw byte math stays on the server", `quota-form.tsx:9-12`); `setOrgStorageQuota` (`actions.ts:14-44`): empty input → `setOrgQuota(orgId, null)` = back to the equal split (`:26-30`); else `Math.round(gb × 2³⁰)` bytes (`:35`); service validation errors (negative, > pool) surface verbatim; revalidates `/storage`.
- The page copy closes the loop: "Users see their organisation's share as their Drive limit in webmail" (`page.tsx:102`).

---

## 7. Tests & enforced invariants

`tests/unit/drive-service.test.ts` (258 — two-org `OrgDirectory` fixture, 1000-byte pool "so the byte math stays readable", `:17-46`):

- **Listing**: folders before files, case-insensitive (`archive` before `Reports`, `:67-76`); breadcrumbs root→open folder (`:78-84`); **cross-owner listings empty and foreign folder ids read as not-found** (`:86-97`).
- **Files**: upload→rename→download round-trips bytes **under the current name** (`:101-111`); move between folders works and **moving a folder inside itself is rejected** (`:113-123`); uploads into a file or a missing parent rejected (`:125-130`).
- **The pool** (`:133-184`): equal 500/500 split enforced per org, the other org's share untouched (`:134-141`); pinned override honoured live, remainder reflows, clearing restores the split (`:143-153`); negative / larger-than-pool overrides rejected (`:155-159`); **generous pins can't overflow the pool** — `StoragePoolExhaustedError` (`:161-167`); **disk-reserve gate**: 300 free − 100 incoming < 250 reserve fails, 40 passes (`:169-176`); `usage()` reports org share (`:178-183`).
- **Trash** (`:186-235`): trashed items vanish from live listings **but their bytes still block uploads** ("Google Drive semantics", `:187-196`); restore falls back to the root when the folder is gone (`:198-208`); **delete-forever removes the whole subtree, its blobs, and frees the quota** — and refuses non-trashed items (`:210-222`); empty-trash is owner-scoped (`:224-234`).
- **Admin overview**: pool/used/diskFree totals, per-org rows with pinned vs equal-split quotas and file counts (`:237-257`).

`tests/unit/search.test.ts` (146) — the pure layer: quoted phrases kept whole and free text lower-cased (`:34-37`); every operator parsed (`:39-50`); **unknown/malformed operators degrade to free text** (`colour:red`, `after:yesterday`, `larger:huge`, `:59-63`); empty-query detection (`:65-69`); size parsing and rejections, extension edge cases (`.env`, `archive.tar.gz`, trailing dot) and category classification by type then extension (`:73-105`); term ANDing, **live/trashed separation**, and each filter (`:108-137`); ranking order exact > prefix > word start > buried, and filter-only queries scoring 0 (`:140-155`).

`tests/unit/drive-search.test.ts` (154) — the service: a hit anywhere reports its folder path (`:46-56`); folders match too and `type:folder` narrows to them (`:58-67`); **an empty query returns nothing, not the whole Drive** (`:69-76`); **another user's files never appear** (`:78-83`); trashed items — **including descendants of a trashed folder, which carry no `trashedAt`** — are hidden unless `in:trash` (`:85-97`); folder scope covers the whole subtree (`:99-110`); a foreign scope folder throws not-found (`:112-118`); closest name match ranks first (`:120-133`); type/extension filters work with no free text (`:135-144`); the limit caps hits while `total`/`truncated` stay truthful (`:146-153`).

`tests/unit/quota.test.ts` (69): every `computeOrgQuotas` case in the §2 table (single org, equal split, floored thirds, override + remainder, pool-capped override, zero-not-negative, ghost overrides ignored, empty list, `DEFAULT_POOL_BYTES === 50 GiB`, `:10-59`) + `formatBytes` scales (`:62-68`).

`tests/unit/adapters.test.ts` (78): `FileDriveRepo` round-trips across instances, case-insensitive owner scoping, deletes (`:32-43`); `FileQuotaOverrideStore` persists and null-clears (`:45-54`); blob store round-trips bytes+metadata, **rejects traversal ids (`../etc/passwd`)**, deletes (`:56-68`); `StatfsDiskMonitor` reports free bytes for an existing path **and for a not-yet-created child** (the ancestor walk, `:70-78`).

---

## 8. Risks / gaps

- **Check-then-act quota gates**: `ensureCapacity` reads the ledger, then the blob write + node save happen later (`drive-service.ts:156-177`) with no lock — N concurrent uploads can each pass gate 3 and jointly overshoot the org share (bounded by in-flight-requests × 100 MB). Same for the pool gate. Single-process webmail keeps this a small window, not an impossibility.
- **Orphaned blobs on partial failure**: if `repo.save` fails after `blobs.put` succeeded (`:158-177`), the `.bin`/`.json` pair stays on disk referenced by nothing — invisible to `usageByOrg` (which sums **nodes**, `:424-435`), uncounted against any quota, and never garbage-collected (no sweep exists). Real disk use can therefore exceed the ledger; only gate 1 (statfs) notices.
- **`deleteSubtree` deletes the root record first** (`:406-416` — BFS order pushes the root, then children): a crash mid-loop leaves descendants as live-but-unreachable nodes (dangling `parentId`) that still count against the org quota with **no user-visible path to remove them** (they appear in no listing and no trash). Per-node blob-then-record ordering also means a crash between the two leaves a record whose download 404s.
- **Folder count is ungated**: folders weigh 0 bytes and skip all three gates, and `drive-nodes.json` is one pretty-printed array rewritten on every mutation and re-read via `repo.all()` on **every upload and usage check** (`:289,357`) — unbounded node counts degrade every request. Fine at this deployment's scale; a node-count cap or per-owner file split is the fix if Drive grows.
- **Whole-file memory buffering both ways**: the upload route buffers the full multipart body (`route.ts:44` — hence the 100 MB cap) and `download` materialises the entire blob (`drive-service.ts:275-282`); no streaming. Also, the 100 MB cap lives **only in the route** — `DriveService.upload` itself has no size ceiling, so any future non-route caller (e.g. "save attachment to Drive") must bring its own cap or rely purely on the quota gates.
- **Search is a full scan with no content index**: every query re-reads the owner's whole node list and walks ancestors per node (`drive-service.ts:171-212`) — fine for per-user Drives at this scale, but it is O(nodes) per keystroke-driven search, and it can only see names and stored metadata: **file *contents* are never searched** (no text extraction, no OCR). Results are also capped at 100 hits by default (`truncated` says when more matched), with no pagination past the cap.
- **No per-user quotas or admin file management**: accounting stops at the org — one user can consume their whole org's share, the admin `/storage` page can't see per-user usage, and admins have no way to inspect or delete another user's files (only pin quotas). Reclaiming a departed user's bytes currently means their files sit in the pool forever (compounding the ghost-org note at `drive-service.ts:308-309`).
- **Client-supplied `contentType` is stored and replayed** on download (`route.ts:31`) — deliberately defused by forced `attachment` disposition + `nosniff` + `no-store` (`:13-17,30-35`). The invariant to protect: never add an inline/preview mode on the app origin without re-deriving or allow-listing the type.
- **Demo profile skips the disk gate entirely**: with no `IDENTITY_STORE_DIR`/`DRIVE_STORE_DIR` the composition falls back to in-memory stores and `FixedDiskMonitor(null)` (`index.ts:76-84`), so gate 1 never fires and all Drive state dies on restart — correct for local dev, worth knowing when demoing quota behaviour.
- **Folder-page catch-all 404**: `folder/[id]/page.tsx:14-19` turns *every* listing error into `notFound()` — including a genuine store read failure (fail-loud `JsonKeyedStore` throw), which would masquerade as a missing folder instead of a 500.
