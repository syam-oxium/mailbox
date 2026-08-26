# Flow: Restoring document version (6 frames)

> Source: `pandadoc-flows/Restoring-document-version/PandaDoc Web Restoring document version 0..5.png`
> Dark "curated by Mobbin" footer band = capture artifact.

## 1. Purpose

Roll a document back to an earlier snapshot. The user opens **Version history** from the ⋮ menu, browses a timeline of automatic snapshots (grouped by day, timestamped, attributed to an author), previews an older version read-only, confirms **Restore**, and gets a NEW current version annotated "Restored from …" — history is append-only.

## 2. Frame-by-frame narrative

### Frame 0 — Editor baseline
Standard editor for "JDMobbin Contract" (Draft, SGD 0.00, 2 pages, Content panel open with the empty "Start typing name or email" fillable-fields selector; page shows logo, heading, video embed).

### Frame 1 — Document menu
The ⋮ kebab menu is open over the right side (document now `Agreement 1 JDMobbin Contract`, $0.00, 3 pages). Full menu as in the Download flow: Settings ›, Workflow, **Version history**, Resolved comments/suggestions, — Collaborate, — Transfer data to ⓘ, — Convert to Template, — Layout setup `US Letter`, Download ›, Print, — Delete. The user picks **Version history**.

### Frame 2 — Version history screen (current version selected)
Full-screen takeover (editor chrome replaced):
- Top bar: **← Back** (left); centered **`Apr 22, 2024` 3:28 PM** (date bold, time regular).
- Content header row: **JDMobbin Contract** (left) and **`1 of 1 document`** (right) — bundle position indicator.
- Read-only page preview beneath: logo, "JDMobbin Web Design Agreement", `[Client Address]`, video, and a table with header cells **Header Column 1** / **Header Column 2**.
- Right sidebar (**Version history**):
  - Header: `Version history`
  - Group label: `TODAY` (uppercase grey)
  - Entries (top→bottom, all authored by `Jane Doe`):
    1. **Apr 22, 2024** 3:28 PM — `Current version` — Jane Doe ← selected: date in blue, 3px blue accent bar on the left edge
    2. **Apr 22, 2024** 3:19 PM — Jane Doe
    3. **Apr 22, 2024** 2:42 PM — Jane Doe
    4. **Apr 22, 2024** 1:08 PM — Jane Doe
    5. **Apr 22, 2024** 1:07 PM — Jane Doe
    6. **Apr 22, 2024** 10:46 AM — Jane Doe
    7. **Apr 22, 2024** 10:31 AM — Jane Doe
    8. **Apr 22, 2024** 10:15 AM — Jane Doe
  - Rows separated by hairlines.

### Frame 3 — Older version selected
User clicked the 3:19 PM entry:
- Top-center timestamp switches to **Apr 22, 2024 3:19 PM**.
- The 3:19 row becomes selected (blue date + blue left accent bar) and shows a **restore icon** (clock with counter-clockwise arrow) at the row's right edge; "Current version" remains labeled on the 3:28 entry.
- The preview re-renders that snapshot (title now fits one line — subtle layout difference proving content swap).

### Frame 4 — Restore confirmation modal
Clicking the restore icon opens a centered modal (background dimmed):
- Title: **Restore this version** + X
- Body: *"Are you sure? Your current document will be restored to the version from Apr 22, 2024, 3:19 PM"*
- Buttons: `Cancel` (grey ghost) / **`Restore`** (solid **blue** — notably not green)

### Frame 5 — Post-restore: new current version
- Top-center now **Apr 22, 2024 4:33 PM**.
- Sidebar gains a new top entry: **Apr 22, 2024 4:33 PM** — `Current version • Restored from Apr 22, 2024, 3:19 PM` — Jane Doe (selected: blue date + accent bar).
- All previous entries remain intact below (3:28 PM, 3:19 PM, 2:42 PM, 1:08, 1:07, 10:46, 10:31, 10:15) — nothing was deleted; restore appended a new snapshot whose content equals the 3:19 version.

## 3. Exhaustive UI inventory

### Version history screen
| Region | Details |
|---|---|
| Top bar | white, hairline bottom border; `← Back` (arrow + label, grey); centered bold date + regular time of the previewed version |
| Doc header | doc name left (18px bold); `1 of 1 document` right (grey) — stepper for multi-doc bundles |
| Preview | exact page render, non-interactive; grey backdrop when modal open |
| Sidebar | ~420px, white; `Version history` 18px bold; day group labels (`TODAY`); entry = line 1: bold date + grey time (+ optional metadata line), line 2: author name |
| Entry metadata | `Current version` (grey) on the head snapshot; after restore: `Current version • Restored from Apr 22, 2024, 3:19 PM` |
| Selection | blue text date + 3px blue vertical accent bar flush to the sidebar's left edge |
| Restore affordance | icon-only button (history-restore glyph), right-aligned inside the selected non-current row; not present on the current version |

### Restore modal
Title `Restore this version`; body exactly: `Are you sure? Your current document will be restored to the version from Apr 22, 2024, 3:19 PM`; `Cancel` + blue `Restore`.

## 4. Interaction & motion details
- Version history is a **route/screen**, not a panel — Back returns to the editor.
- Selecting an entry previews it instantly (no confirm needed to look).
- Restore is icon-triggered on the selected row, then confirmed via modal — two-step protection.
- Restore semantics: append-only. A new snapshot becomes "Current version" with provenance text; earlier and later snapshots all remain browsable.
- Blue is used for the whole versioning subsystem (selection, links, Restore button), separating it from the green action language of the editor.

## 5. Visual design notes
- Timeline is flat list grouped by relative day (`TODAY`), newest first; times without dates would suffice but the full date is repeated in bold per row.
- The centered header timestamp doubles as the "what am I looking at" indicator while previewing.
- Provenance is expressed inline in the metadata line rather than via icons ("Restored from …").

## 6. Data-model implications
```
versions: [
  { id, createdAt, author, snapshot,          // full content snapshot
    isCurrent: boolean,
    restoredFrom?: versionRef }               // provenance when created by restore
]
```
- Snapshots are frequent and automatic (8 in one day, minutes apart — likely checkpoint-on-edit-pause), always attributed to a user.
- Restore = copy(oldSnapshot) → new head version; never rewrites or truncates history.
- The `1 of 1 document` counter means versioning applies per document inside a potentially multi-document bundle; the preview must be able to render any historical snapshot with the same renderer as presentation mode.
