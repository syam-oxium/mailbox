# drive — Deep Dive

> Google Drive-style file storage (SYS-DRV): per-user folders and files whose bytes are accounted
> per **organisation** against one fixed pool of server disk (`STORAGE_POOL_BYTES`, default 50 GB)
> divided between the organisations — equal shares unless the admin pins a per-org quota. Every
> upload passes **three admission gates in order**: real volume free space (statfs reserve), the
> pool total, then the org's share. Trash uses root-marking semantics (only the trashed root
> carries `trashedAt`; descendants become unreachable but keep counting until deleted forever).
> **Link sharing (SYS-DRV-002)** adds a second, accountless audience: capability links to one file
> or one folder subtree, read-only, optionally password-locked and/or time-limited, revocable, and
> deleted with the node they point at.
> Surfaces: webmail `/mail/drive` (browse/upload/trash/share), the public `/s/<token>` page, and
> admin console `/storage` (pool + per-org meters, quota pinning). Root: `services/drive/`. System
> IDs in code: `drive-service.ts:92`, `share-service.ts:97`.

All paths below are relative to `/Users/syamraju/Projects/Mailbox/email-platform/services/drive/` unless absolute.

---

## 1. Source map

```
src/
├── domain/
│   ├── node.ts           (65 lines)  DriveNode entity, name validation, listing order
│   ├── quota.ts          (85)        pool constants, quota errors, computeOrgQuotas, formatBytes
│   └── share.ts          (136)       ShareLink entity, share errors+codes, access/password/expiry rules
├── application/
│   ├── drive-service.ts  (486)       browse / create / organise / trash / download / quota+admin
│   └── share-service.ts  (443)       mint/manage links + the public open/browse/download side
├── ports/outbound/
│   └── ports.ts          (89)        DriveRepo, DriveBlobStore, QuotaOverrideStore, DriveShareStore, ShareSecrets, DiskMonitor, OrgDirectory
├── adapters/outbound/
│   ├── file-store.ts     (143)       drive-nodes.json + quota-overrides.json + drive-shares.json JsonKeyedStores
│   ├── file-blob-store.ts (72)       driveblob_<id>.bin + <id>.json sidecars
│   ├── share-secrets.ts  (31)        tokens/grants (randomToken 24B) + scrypt link passwords
│   ├── statfs-disk.ts    (29)        real free-space probe via statfs(2)
│   └── in-memory.ts      (132)       test/demo adapters + SingleOrgDirectory
└── index.ts              (102)       barrel + quotaPolicyFromEnv() + createDrive()
tests/unit/
├── drive-service.test.ts (347)       listing, org scoping, gates, trash, admin overview
├── share-links.test.ts   (317)       minting, scoping, passwords, expiry, revoke, cascade delete
├── quota.test.ts         (65)        computeOrgQuotas edge cases + formatBytes
└── adapters.test.ts      (132)       file stores round-trips, traversal ids, statfs probe, secrets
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

### `src/domain/share.ts`

- Module doc (`share.ts:3-18`): the token in the URL **is** the whole credential, so it is minted server-side from random bytes and never derived from anything guessable; a password-locked link trades the password for a **grant** the browser replays, so the password never travels twice and never lands in a URL; `access` is the ceiling (`view` = names/sizes/types only, `download` = also the bytes); **links never grant writes**. Pure — the webmail client imports this module, so no node builtins.
- **`ShareLink`** (`:23-50`) — see §2. Note `unlockSecret` (`:36-39`): "Rotated on every password change, which revokes outstanding unlocks."
- Typed errors with stable codes (`:52-72`): `SharePasswordRequiredError` → `DRIVE_SHARE_PASSWORD_REQUIRED`, `SharePasswordIncorrectError` → `DRIVE_SHARE_PASSWORD_INCORRECT`, `ShareDownloadNotAllowedError` → `DRIVE_SHARE_DOWNLOAD_DENIED`.
- **`isSharePasswordRequired(error)`** (`:66-76`) — compares the CODE, not the class: Next loads this module twice (package barrel for the service, subpath for the page), and two copies of the class make `instanceof` quietly false, which would turn every locked link into a 404 instead of a password prompt. (That exact bug was observed and fixed during the build.)
- Rules: `normalizeShareAccess` (`:80-85`, anything but view/download rejected), `normalizeSharePassword` (`:88-99`, 6–128 chars), `normalizeShareExpiry` (`:104-112`, a real instant strictly in the future; `null` = never), `isShareExpired`/`isShareActive` (`:114-123`), `shareStatus` → `active | revoked | expired` (`:128-132`).

### `src/application/drive-service.ts`

- Shapes: `DriveActor {email}` (`drive-service.ts:27-29`), `DriveDeps` (`:31-40` — repo, blobs, overrides, disk, orgs, clock, ids, policy), `DriveUpload` (`:42-46`), `FolderListing {folder, entries, breadcrumb}` (`:53-59`), `DriveUsage` (`:61-66`), `OrgStorageRow` (`:68-76` — incl. `overrideBytes: number | null`), `StorageOverview` (`:78-84`).
- Class doc (`:91-98`): the three gates in order, trash-keeps-counting, and **"Cross-owner access always reads as 'not found' so ids never leak existence."**
- **Browsing** — `listFolder` (`:104-110`): resolves the folder through `ownedLiveFolder` (null = root), filters the owner's nodes to `parentId === folderId && isLive`, sorts with `compareNodes`, builds the breadcrumb. `listTrash` (`:112-117`): `trashedAt !== null`, newest-trashed first.
- **Creating** — `createFolder` (`:121-143`): validates the parent (live, owned, a folder), `orgId` resolved from the owner's email **at creation time** (`:131`), `sizeBytes: 0`. **`upload`** (`:145-179`): parent check → `normalizeNodeName(filename)` → **empty files rejected** (`:153`) → org resolution → **`ensureCapacity(orgId, byteLength)`** (`:156`) → `blobs.put` (`:158-161`) → node persisted with `sizeBytes: stored.size` + `blobId` (`:163-177`).
- **Organising** — `rename` (`:183-192`, re-validates the name). **`move`** (`:194-219`): rejects `newParentId === node.id` (`:197`); target must be an owned live folder; then **walks UP from the target through the owner's node map — landing anywhere under the moved folder is a cycle** (`:200-211`, seen-set guarded).
- **Trash** — `trash` (`:223-230`): idempotent (`:225` — already-trashed returns unchanged); stamps `trashedAt` on the root only. `restore` (`:232-250`): only trashed items (`:235`); **if the containing folder was itself trashed or deleted, restores to the Drive root** (`:236-241`). `deleteForever` (`:252-259`): **only items in the trash** (`:255-257`) → `deleteSubtree`. `emptyTrash` (`:261-266`): every trashed root of the owner; returns the count.
- **`download`** (`:270-283`): files only (`:272-274`); blob fetched by `blobId`; missing bytes → `NotFoundError` (`:276`); **"Serve under the node's CURRENT name so renames are reflected in downloads"** (`:277-282`; contentType prefers the node's copy).
- **Quota + admin** — `usage` (`:287-297`): the actor's org's `{usedBytes, quotaBytes, poolBytes}` for the webmail meter. **`storageOverview`** (`:299-328`): orgs × usage × overrides × live `disk.freeBytes()` in one parallel read; **"Orgs that only exist in stored nodes (e.g. since deleted in admin) still occupy the pool"** (`:308-309`) — the id union keeps their rows visible; rows sorted by name (`:320`). **`setOrgQuota`** (`:330-342`): null clears the pin; else must be a non-negative integer (`:331-334`) **and ≤ the pool** (`:335-339`).
- **`ensureCapacity`** (`:350-373`) — the three gates, doc: "cheapest-to-recover first: real disk head-room (the server must never fill, whatever the ledgers say), then the shared pool, then the org's own share." Gate 1 (`:351-356`): `free - incoming < diskReserveBytes` → `InsufficientDiskSpaceError`; **skipped when the monitor reports `null`**. Gate 2 (`:357-363`): deployment-wide `usedBytes + incoming > poolBytes` → `StoragePoolExhaustedError`. Gate 3 (`:364-372`): org `used + incoming > quota` → `QuotaExceededError` with a formatted, user-facing message ("Empty the trash or ask your administrator for a larger share").
- Internals: `quotasFor` (`:376-383` — quota map over the **union** of directory-listed orgs and any ids that hold bytes); **`ownedNode`** (`:386-390` — missing *and* cross-owner both throw `NotFoundError('Item not found.')`); `ownedLiveFolder` (`:392-397` — non-folder → `ValidationError`, trashed → `NotFoundError`); **`deleteSubtree`** (`:399-417` — BFS from the root over a `childrenOf` index, then per node: **blob delete first, then record delete** `:413-416`); `ownerOf` (`:420-422`, trim + lowercase); `usageByOrg` (`:424-435` — **files only**; folders weigh nothing); `breadcrumbFor` (`:437-449`, seen-set cut).

### `src/application/share-service.ts`

- Class doc (`share-service.ts:88-98`): split from `DriveService` **because the two speak to different audiences** — that one answers the signed-in owner, this one answers strangers, "where the invariant is that nothing — not a revoked link, an expired one, a trashed file, or an id from someone else's Drive — may be distinguishable from *this link does not exist*."
- **Owner side** — `createShareLink` (`:101-137`): owned node, **must be live** ("Restore this item from the trash before sharing it."), access defaults to `download`, password hashed + grant minted together. `listShareLinks` (`:140-172`): newest first, links whose node is gone are filtered out, returns `ShareLinkSummary` (no hash, no grant). `updateShareLink` (`:178-219`): access / expiry / password; **touching the password rotates the grant**. `revokeShareLink` (`:222-230`, idempotent, row kept) and `deleteShareLink` (`:233-236`, row forgotten).
- **Public side** — `unlockShare(token, password)` (`:244-256`): verifies and hands back the grant (empty string when the link has no password). **`openShare(token, auth, folderId)`** (`:264-308`): active link → password gate → optional folder **inside the share** → children of the open folder, `compareNodes` order → access recorded. **`downloadShared(token, nodeId, auth)`** (`:311-337`): same gates plus `access === 'download'` and a file that is really inside the subtree.
- **Internals** — `ownedNode`/`ownedShare` (`:341-356`, cross-account ids read as not-found); **`activeShare`** (`:364-379`): "Revoked, expired, trashed and deleted all collapse into one *not found* — the only signal a stranger ever gets"; **`authorizeShare`** (`:382-393`): grant first (constant-time), then the typed password, else `SharePasswordRequiredError` — **a stale or forged grant simply re-prompts** rather than reporting a wrong password; `recordShareAccess` (`:396-403`, best-effort — a failed counter write must not break the visitor).
- Module helpers (`:406-436`): `toSharedEntry` (strips owner/org/blob before anything goes public), `isReachable` (live, and no trashed/missing folder between the node and the Drive root), **`isWithinShare`** (the containment check that stops a link being pointed at an arbitrary id), `shareBreadcrumb` ("Stops at the share root: a visitor never sees the owner's path").

### `src/ports/outbound/ports.ts`

- **`DriveShareStore`** (`ports.ts:50-58`): save/get/**`findByToken`** ("the public lookup every visitor request makes")/`listByOwner`/delete. **`ShareSecrets`** (`:60-76`): `mintToken`, `mintGrant`, `hashPassword`, `verifyPassword`, `secretsMatch` — "a port because minting and hashing are node:crypto work — the application layer stays free of builtins, and tests stay deterministic."
- `Clock`/`IdGenerator` (`ports.ts:3-9`). **`DriveRepo`** (`:11-19`): save/get/`listByOwner` (live **and** trashed)/`all()` ("Every node across the deployment … — quota accounting reads this", `:16`)/delete. `StoredDriveBlob` (`:21-25`), **`DriveBlobStore`** (`:28-35`, "keyed by server-minted opaque ids (`driveblob_…`)"). **`QuotaOverrideStore`** (`:38-42`): `all()` + `set(orgId, bytes | null)` — "null clears the override (back to the equal split)." **`DiskMonitor`** (`:45-47`): `freeBytes(): number | null` — "null when it cannot be determined."
- **`OrgDirectory`** (`:54-62`) — the anti-corruption port: "services never import each other — the app layer adapts identity-directory onto this": `orgIdForEmail` + `listOrgs`.

### `src/adapters/outbound/file-store.ts`

- `JsonKeyedStore<T>` (`file-store.ts:12-70`) — the platform-standard mtime-aware, atomic (temp+rename 0600, serialized `writeChain`) keyed store; doc (`:6-11`): "Mirrors the tasks/documents/e-stamping services' JsonKeyedStore, **plus `remove` (trash emptying needs it)**." Cross-process sharing rationale in the same doc: mtime reload "is what lets the admin console and webmail share these files live across processes."
- `FileDriveRepo` (`:73-94`): `<dir>/drive-nodes.json` keyed by node id (`:76`); `listByOwner` lower-cases and filters in memory (`:84-87`).
- `FileQuotaOverrideStore` (`:102-115`): `<dir>/quota-overrides.json` keyed by org id (`:105`), rows `{orgId, quotaBytes}`; `set(…, null)` removes the row (`:111-114`).

### `src/adapters/outbound/file-blob-store.ts`

- `BLOB_ID = /^driveblob_[A-Za-z0-9_-]+$/` (`file-blob-store.ts:7`) — get/delete short-circuit on any non-matching id **before** touching the filesystem (`:48,67`), so traversal is impossible (test §7).
- `put` (`:22-45`): `driveblob_` + 18 random bytes base64url (`:26`); bytes at `<id>.bin`, `{contentType, filename≤255}` sidecar at `<id>.json`, both atomic temp+rename 0600 (`:32-39`); returns `{id, size, sha256}`. `get` (`:47-64`, ENOENT → null), `delete` (`:66-71`, force-rm both files).

### `src/adapters/outbound/share-secrets.ts`

- `NodeShareSecrets` (`share-secrets.ts:10-31`) on the platform's shared helpers: `shr_` + `randomToken(24)` (192 bits — "a link URL is a bearer credential that ends up in chat messages and inboxes, so guessing must be hopeless"), grants likewise, and link passwords through the **same async scrypt as account passwords** (`@email-platform/crypto`), so the event loop keeps serving while a visitor's password is verified. `secretsMatch` is `safeEqual` (constant time).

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

### ShareLink (`src/domain/share.ts:23-50`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `shr-<uuid>` |
| `nodeId` | string | the shared file, or the root folder of the shared subtree |
| `ownerEmail` | string | always the owner of `nodeId`; only they can manage the link |
| `token` | string | `shr_<24B-b64url>` — the URL capability, never reused |
| `access` | `view \| download` | the ceiling: listing only, or listing + bytes |
| `passwordHash` | string \| null | scrypt, same parameters as account passwords |
| `unlockSecret` | string \| null | the grant a visitor replays after passing the password; rotates on every password change |
| `expiresAt` | ISO \| null | null = never |
| `revokedAt` | ISO \| null | set by the owner; the row survives so they can see it existed |
| `accessCount` / `lastAccessedAt` | number / ISO \| null | owner-visible activity, bumped on every open and download |

**Invariants:** sharing is read-only — no link grants a write of any kind; a link reaches **exactly** its node's live subtree (`isWithinShare`, `share-service.ts:421-434`) and nothing beside it; unknown, revoked, expired, trashed-above and deleted all surface as the same `NotFoundError('Link not found.')` (`:364-379`); the password is typed once and replaced by a grant (`:244-256`), and rotating the password invalidates every outstanding grant (`:178-219`); a link dies with the node it points at (`drive-service.ts:462-468`); a trashed node (or a trashed folder above it) takes the link off the air and **restoring brings it back** (tested §7).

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

**Trash lifecycle** — `trash` stamps `trashedAt` on the root only (`:223-230`); live listings exclude it and nothing can browse *into* it (`ownedLiveFolder` treats a trashed folder as not-found, `:395`), so descendants become invisible without being touched. Bytes keep counting (Google Drive semantics — `drive-service.test.ts:187-196`). `restore` clears the mark, re-rooting when the parent has since been trashed/deleted (`:236-241`). `deleteForever`/`emptyTrash` BFS the subtree and delete blob-then-record per node (`:399-417`), which is what actually frees quota.

**Organising** — `move` refuses self and any target inside the moved folder's own subtree by walking up from the target (`:194-219`). `rename` re-validates the name; downloads always serve the **current** name (`:277-282`).

**Quota admin** — `storageOverview` (`:299-328`) joins the org directory, the full node ledger, the pinned overrides, and a **live statfs reading** into the admin `/storage` page's model, keeping ghost orgs (deleted in admin but still holding bytes) visible. `setOrgQuota` validates (integer ≥ 0, ≤ pool) and writes through the `QuotaOverrideStore` (`:330-342`).

**Link sharing** — `createShareLink` mints a token for a live owned node; `openShare` resolves a token through `activeShare` (link live → node reachable), then `authorizeShare` (grant, else password, else prompt), then returns a stripped `SharedView` for the shared root or any folder inside it; `downloadShared` adds the `access === 'download'` check and the `isWithinShare` containment check before touching bytes. Bytes always flow through the service — the public route never reads a blob id itself. Revoking is instant (the next request fails `isShareActive`), and `deleteSubtree` prunes every link into the deleted subtree so a token can never outlive its node.

**Consumption** — only the two apps drive this service: webmail pages/actions/API routes for the per-user surface, admin console for `storageOverview` + `setOrgQuota` (§6). Nothing else imports `@email-platform/drive`.

---

## 4. Ports & adapters

Hexagon: application ↔ `ports/outbound/ports.ts`; adapters `FileDriveRepo`, `FileQuotaOverrideStore`, `FileDriveBlobStore`, `StatfsDiskMonitor`, in-memory set, `SingleOrgDirectory`. The **`OrgDirectory`** port is the anti-corruption seam to identity-directory (`ports.ts:54-62`): both apps adapt `identity.service` onto it in their composition roots — `organizationForDomain(email domain)` for `orgIdForEmail` and `listOrganizations()` for `listOrgs`, each degrading to `org-default` / a single "Organisation" row when identity throws (webmail `apps/webmail/lib/platform.ts:586-602`; admin `apps/admin-console/lib/platform.ts:105-121`).

The share hexagon adds two ports: **`DriveShareStore`** (durable links) and **`ShareSecrets`** (token/grant minting and password hashing), so `share-service.ts` holds no `node:crypto` import. `createDrive()` builds **both** services over one dep set and returns `{service, shares, deps}` — webmail exposes them as `platform.drive` and `platform.driveShares`.

Production wiring (both apps, deliberately identical — "BOTH apps must resolve the same directory, like credentials.json", admin `platform.ts:101-104`):

- webmail `apps/webmail/lib/platform.ts:579-615`: imports (`:118-126`), `driveStoreDir = DRIVE_STORE_DIR || <IDENTITY_STORE_DIR>/drive` (`:603-604`), `createDrive({orgs, repo, blobs: <dir>/blobs, overrides, shares, disk: new StatfsDiskMonitor(driveStoreDir)})` (`:605-615`); neither env set → in-memory demo stores. Exposed as `platform.drive` (`:637,712,743`).
- admin `apps/admin-console/lib/platform.ts:101-134`: same resolution (`:122-123`), same adapters (`:124-134`); exposed at `:60,167`.

**Client/server import boundary — drive is compliant.** The barrel (`index.ts`) exports the `node:fs`/`node:crypto` adapters, so client components must not import it. The webmail Drive view (a client component) imports `formatBytes` via the **subpath** `@email-platform/drive/domain/quota` (`apps/webmail/app/mail/drive/drive-view.tsx:24`), enabled by the package's `./*` export map (`package.json:6-9`) plus webmail's tsconfig paths entry (`apps/webmail/tsconfig.json:33-35`). The admin `/storage` page imports the barrel (`page.tsx:11`) but is a **server** component, so that's fine; its client half (`quota-form.tsx`) imports nothing from the service.

---

## 5. Persistence ("DB") schema

Under **`<DRIVE_STORE_DIR>`** (default `<IDENTITY_STORE_DIR>/drive` → `/data/drive` in compose, where `IDENTITY_STORE_DIR=/data`, `deploy/compose/docker-compose.yml:28`); in-memory when neither env is set. Compose sets none of `STORAGE_POOL_BYTES` / `STORAGE_DISK_RESERVE_BYTES` / `DRIVE_STORE_DIR`, so production runs the 50 GB / 2 GB defaults co-located on the `appdata` volume. JsonKeyedStore mechanics: atomic temp+rename, 0600, mtime reload, serialized writes (`file-store.ts:12-70`).

```
<DRIVE_STORE_DIR>/                    (/data/drive in prod)
├── drive-nodes.json                  FileDriveRepo (file-store.ts:76) — every DriveNode, live + trashed
├── quota-overrides.json              FileQuotaOverrideStore (file-store.ts:105) — admin-pinned org quotas
├── drive-shares.json                 FileDriveShareStore (file-store.ts:122) — every ShareLink, incl. revoked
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

- **`drive-shares.json`** — array of `ShareLink` (`file-store.ts:122`). A password-locked folder link and an open file link:

```json
[
  { "id": "shr-7d2…", "nodeId": "drv-6f1…", "ownerEmail": "priya@acme.com",
    "token": "shr_Qp7v…", "access": "download",
    "passwordHash": "scrypt$16384$8$1$…", "unlockSecret": "QmF0…",
    "expiresAt": "2026-08-24T10:00:00.000Z",
    "createdAt": "2026-08-17T10:10:00.000Z", "updatedAt": "2026-08-17T10:10:00.000Z",
    "revokedAt": null, "accessCount": 3, "lastAccessedAt": "2026-08-18T08:12:40.110Z" },
  { "id": "shr-b91…", "nodeId": "drv-9c4…", "ownerEmail": "priya@acme.com",
    "token": "shr_Zm4t…", "access": "view",
    "passwordHash": null, "unlockSecret": null, "expiresAt": null,
    "createdAt": "2026-08-17T10:12:00.000Z", "updatedAt": "2026-08-17T10:12:00.000Z",
    "revokedAt": null, "accessCount": 0, "lastAccessedAt": null }
]
```

  **This file holds bearer credentials.** Tokens are stored in the clear (they must be shown again in the Share dialog, exactly like the documents service's signer tokens) — 0600 like every other store, and the reason link passwords are hashed rather than stored beside them. Only webmail writes it.

- **Blob files** — ids gated by the strict `driveblob_` regex before any filesystem access (`file-blob-store.ts:7,48,67`; traversal test `tests/unit/adapters.test.ts:64`).
- **Split single-writer coupling** (unusual — most stores have one writing process for *all* their files): webmail writes `drive-nodes.json` + `blobs/` (uploads, renames, trash); the **admin console writes only `quota-overrides.json`** (quota pins); each reads the other's file live via mtime reload. See data-stores.md §2.15/§4.

---

## 6. UI flow

### Webmail — `/mail/drive` (all under `apps/webmail/`)

- **Entry** — the "Drive" rail module (`components/app-rail.tsx:46`, `HardDrive` icon).
- **Pages** (all `force-dynamic`, resolving the signed-in user via `platform.owner` — session email with the demo fallback, `lib/platform.ts:751-753`): root `app/mail/drive/page.tsx:9-35`; folder `folder/[id]/page.tsx:10-39` — **any listing error (foreign/unknown/trashed id) 404s via `notFound()`** ("no existence leak", `:14-19`); trash `trash/page.tsx:9-33`. Each loads the listing + `usage` + the move-dialog `folderOptions` in parallel.
- **`drive-vm.ts`** — the server→client boundary: `DriveEntryVM` strips owner/org/blob internals ("no owner/org/blob internals cross to the browser", `drive-vm.ts:4-13`); `folderOptions` (`:49-66`) flattens the live folder tree into "A / B / C" labels, seen-set-guarded; `loadUsage` (`:68-75`).
- **`drive-view.tsx`** (client, 477 lines) — one component for browse *and* trash, switched by `mode` (`:90-95`): org **storage meter** ("X of Y used — your organisation's share of the Z server pool", `:153-164`), breadcrumbs (`:178-213`), toolbar (New folder / Upload / Trash link, or Empty trash in trash mode, `:215-258`), folders-first table with per-row menus (Download / Rename / Move to… / Move to trash; Restore / Delete forever in trash, `:262-393`), name + move dialogs (`:395-474`). `formatWhen` uses a **fixed en-GB locale** — "a server/browser locale mismatch is a hydration error" (`:64-69`). Mutations go through server actions; **uploads POST `/api/drive/upload` per file, sequentially, stopping at the first failure and surfacing the server's exact quota message** (`:127-149`).
- **Server actions** (`app/mail/drive/actions.ts`) — one `run()` envelope (auth via `getActor()`, `DomainError` message pass-through, `:20-29`) around createFolder / rename / move / trash / restore / deleteForever / emptyTrash (`:31-88`); each revalidates `/mail/drive` + `/mail/drive/trash` (`:12-15`).
- **`POST /api/drive/upload`** (`app/api/drive/upload/route.ts`) — an API route because server-action bodies are size-capped (doc `:8-14`). **100 MB per-file cap** (`:17`), rejected via Content-Length *before* `formData()` buffers ("Content-Length can be spoofed on chunked bodies, so the post-buffer cap below stays authoritative", `:29-34,46-48`); empty files 400 (`:45`); service errors: the three storage codes → **HTTP 507**, other `DomainError`s → 400, else 500 (`:60-67`) — "its DomainError messages are exactly what the user should read, so they pass through verbatim."
- **Sharing — `share-dialog.tsx`** (client, 323 lines) reached from the row menu's "Share link…" (`drive-view.tsx`). Loads the node's links **when the dialog opens** (`:88-110` — "links are only ever needed while the dialog is open"); each row shows the access level, a lock when password-protected, the expiry/status line and "Opened N times, last …", with Copy / Revoke (active) or a delete button (revoked/expired), plus an inline access switch; the create form offers access, expiry (never / 1 / 7 / 30 days) and an optional password. **The absolute URL is assembled in the browser** — the server hands out the path `/s/<token>` (`drive-vm.ts`, `ShareLinkVM.path`) and the client prefixes `window.location.origin`, "so no app ever has to be told its public hostname". A refused clipboard write surfaces the URL instead of failing silently (`:118-131`).
- **Share actions** (`app/mail/drive/actions.ts`) — `runShares()` mirrors `run()` but answers with the node's refreshed link list (`ShareLinksResult`), so the dialog never re-fetches: list / create / update / revoke / delete. **Expiry is days → an absolute instant on the SERVER clock** (`expiryFromDays`), never the browser's.
- **`GET /api/drive/<id>`** (`app/api/drive/[id]/route.ts`) — download. **"Always served as an attachment: Drive files are arbitrary user uploads, so rendering them inline on this origin would be an XSS surface"** (`:13-17`); RFC 5987 filename encoding (`:8-11`); `X-Content-Type-Options: nosniff` + `Cache-Control: private, no-store` (`:30-35`); every failure (incl. foreign ids) → 404 (`:37-39`).

### Webmail — the PUBLIC `/s/<token>` surface (no account)

- **`app/s/[token]/page.tsx`** (`force-dynamic`) — reads the grant cookie, calls `platform.driveShares.openShare(token, {grant}, searchParams.folder ?? null)`. A `DRIVE_SHARE_PASSWORD_REQUIRED` error (matched **by code**, see `share.ts`) renders the unlock card; **every other failure `notFound()`s**, so a link can never be used to probe what a Drive contains.
- **`share-unlock.tsx`** (client) — the gate. "Deliberately says nothing about what is behind it — not the file name, not who shared it — until the password is right." Posts to `unlockShareLink` (`app/s/[token]/actions.ts`), which sets the grant cookie and revalidates.
- **`share-cookie.ts`** — the cookie contract shared by page, action and download route: name `ep_share_<token>` (so one browser can hold grants for several links), httpOnly, path `/` (the download route needs it too), 12 hours, `Secure` via webmail's one `useSecureCookie()` rule (`lib/session.ts`). The value is a server-minted secret, **never the password**.
- **`share-view.tsx`** (server) — a file card with a Download button, or a read-only folder listing with breadcrumbs that stop at the shared root. View-only links say so instead of offering downloads. No app shell and no navigation into the rest of the product.
- **`GET /api/drive/share/<token>/<nodeId>`** — the public download. **Every gate is re-checked here** (link live, grant valid, downloads allowed, node really inside the subtree) "because this route is reachable without a session and the page that linked here proves nothing". Same `attachment` + `nosniff` + `no-store` headers as the signed-in download; any failure is a flat 404.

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

`tests/unit/quota.test.ts` (69): every `computeOrgQuotas` case in the §2 table (single org, equal split, floored thirds, override + remainder, pool-capped override, zero-not-negative, ghost overrides ignored, empty list, `DEFAULT_POOL_BYTES === 50 GiB`, `:10-59`) + `formatBytes` scales (`:62-68`).

`tests/unit/share-links.test.ts` (317 — one org, a windable clock, the real `NodeShareSecrets` so the crypto under test is the crypto that ships):

- **Minting/management**: the token matches `shr_[A-Za-z0-9_-]{32,}` and the link lists against its node; **another account can neither share your node nor see, revoke or delete your links**; a trashed item cannot be shared; past expiries and unknown access levels rejected.
- **Reach**: a file link opens and downloads; a folder link browses its subtree with breadcrumbs — and **a sibling folder or a file outside the share is as invisible as a made-up id** ("the link is a capability for ONE subtree"); view-only links list files but refuse the bytes; opens and downloads are both counted.
- **Passwords**: prompt → wrong password → unlock → grant replays; **a forged or stale grant simply re-prompts** rather than reporting a wrong password; changing the password invalidates the old grant; clearing it opens the link; minimum length enforced.
- **Going dark**: revoked (row stays, status `revoked`, then deletable), expired (clock wound forward, status `expired`), trashed above (and **back on restore**), deleted forever (**both the folder's and the file's links are gone**), unknown/empty token.

`tests/unit/adapters.test.ts` (132): `FileDriveRepo` round-trips across instances, case-insensitive owner scoping, deletes (`:32-43`); `FileQuotaOverrideStore` persists and null-clears (`:45-54`); blob store round-trips bytes+metadata, **rejects traversal ids (`../etc/passwd`)**, deletes (`:56-68`); `FileDriveShareStore` persists links across instances, finds by token, scopes owners case-insensitively and deletes; `NodeShareSecrets` mints distinct high-entropy tokens, compares grants in constant time (including the length mismatch) and round-trips a password hash that does not contain the password; `StatfsDiskMonitor` reports free bytes for an existing path **and for a not-yet-created child** (the ancestor walk, `:70-78`).

---

## 8. Risks / gaps

- **Check-then-act quota gates**: `ensureCapacity` reads the ledger, then the blob write + node save happen later (`drive-service.ts:156-177`) with no lock — N concurrent uploads can each pass gate 3 and jointly overshoot the org share (bounded by in-flight-requests × 100 MB). Same for the pool gate. Single-process webmail keeps this a small window, not an impossibility.
- **Orphaned blobs on partial failure**: if `repo.save` fails after `blobs.put` succeeded (`:158-177`), the `.bin`/`.json` pair stays on disk referenced by nothing — invisible to `usageByOrg` (which sums **nodes**, `:424-435`), uncounted against any quota, and never garbage-collected (no sweep exists). Real disk use can therefore exceed the ledger; only gate 1 (statfs) notices.
- **`deleteSubtree` deletes the root record first** (`:406-416` — BFS order pushes the root, then children): a crash mid-loop leaves descendants as live-but-unreachable nodes (dangling `parentId`) that still count against the org quota with **no user-visible path to remove them** (they appear in no listing and no trash). Per-node blob-then-record ordering also means a crash between the two leaves a record whose download 404s.
- **Folder count is ungated**: folders weigh 0 bytes and skip all three gates, and `drive-nodes.json` is one pretty-printed array rewritten on every mutation and re-read via `repo.all()` on **every upload and usage check** (`:289,357`) — unbounded node counts degrade every request. Fine at this deployment's scale; a node-count cap or per-owner file split is the fix if Drive grows.
- **Whole-file memory buffering both ways**: the upload route buffers the full multipart body (`route.ts:44` — hence the 100 MB cap) and `download` materialises the entire blob (`drive-service.ts:275-282`); no streaming. Also, the 100 MB cap lives **only in the route** — `DriveService.upload` itself has no size ceiling, so any future non-route caller (e.g. "save attachment to Drive") must bring its own cap or rely purely on the quota gates.
- **No per-user quotas or admin file management**: accounting stops at the org — one user can consume their whole org's share, the admin `/storage` page can't see per-user usage, and admins have no way to inspect or delete another user's files (only pin quotas). Reclaiming a departed user's bytes currently means their files sit in the pool forever (compounding the ghost-org note at `drive-service.ts:308-309`).
- **Client-supplied `contentType` is stored and replayed** on download (`route.ts:31`) — deliberately defused by forced `attachment` disposition + `nosniff` + `no-store` (`:13-17,30-35`). The invariant to protect: never add an inline/preview mode on the app origin without re-deriving or allow-listing the type.
- **A share token is a bearer credential in a plain file**: `drive-shares.json` stores tokens unhashed (they must be re-displayable in the Share dialog), so read access to the Drive store dir is read access to every shared file — the same trade the documents service makes for signer tokens. Hashing them would cost the "Copy link" affordance; the mitigations in place are 0600 files, 192-bit tokens and per-link revocation.
- **No rate limiting on the public surface**: `/s/<token>` and the share download accept unlimited attempts from anyone. Guessing a 192-bit token is hopeless, but a **link password** is human-chosen and only length-checked (≥6) — an attacker holding the URL can grind it, paying one scrypt verification per try. A per-token attempt budget is the fix if link passwords are relied on for anything sensitive.
- **Every public open writes the shares file**: `recordShareAccess` persists `accessCount`/`lastAccessedAt` on each open and download, so a hammered public link rewrites `drive-shares.json` on every request (serialized by the store's write chain, so safe — but it is write amplification an anonymous caller controls). Debouncing the counter, or moving it out of the link row, is the fix if a link is ever posted somewhere busy.
- **Share access is not audited**: the link row counts opens but records nothing about *who* — no IP, no timestamps beyond the last one, no per-file trail. A deployment that needs "who downloaded this" cannot answer it from these stores.
- **Demo profile skips the disk gate entirely**: with no `IDENTITY_STORE_DIR`/`DRIVE_STORE_DIR` the composition falls back to in-memory stores and `FixedDiskMonitor(null)` (`index.ts:76-84`), so gate 1 never fires and all Drive state dies on restart — correct for local dev, worth knowing when demoing quota behaviour.
- **Folder-page catch-all 404**: `folder/[id]/page.tsx:14-19` turns *every* listing error into `notFound()` — including a genuine store read failure (fail-loud `JsonKeyedStore` throw), which would masquerade as a missing folder instead of a 500.
