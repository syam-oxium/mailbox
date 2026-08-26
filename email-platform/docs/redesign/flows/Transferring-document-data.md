# Flow: Transferring document data (8 frames)

> Source: `pandadoc-flows/Transferring-document-data/PandaDoc Web Transferring document data 0..7.png`
> Dark "curated by Mobbin" footer band = capture artifact.

## 1. Purpose

Carry the current document's data (recipients/CCs and variable values) into a **new document created from a template**. From the ⋮ menu, "Transfer data to" opens a template picker ("New document"), then a **role-assignment step** pre-populated with the source document's people, and finally opens the freshly created document with variables already resolved from the transferred data.

## 2. Frame-by-frame narrative

### Frame 0 — Menu entry
Editor for `Agreement 1  JDMobbin Contract` (Draft, $0.00, 3 pages). Kebab ⋮ menu open (full menu as documented in the Download flow). The relevant row: **Transfer data to** with an ⓘ info icon right-aligned (tooltip affordance explaining the feature). User clicks it.

### Frame 1 — "New document" template picker
Centered wide modal (~930px):
- Title: **New document** + X
- Tabs: **My templates** (active — green underline) | `Shared templates`; 🔍 search icon at the right end of the tab row.
- Grey content area, group label `Recent`, then a vertical list of template rows (page/file glyph + name):
  1. **New Template**
  2. **Website Development Proposal & Agreement**
  3. **Sample Sales Quote**
  4. **Sample Invoice**
  5. **Start exploring here! (Product guide)**
  6. **Sample Sales Proposal**

### Frame 2 — Role assignment step (pre-filled CCs)
Choosing the template advances the same modal to: **New document: Website Development Proposal & Agreement** + X.
- Section: **Assign people to roles**
  - Row 1: orange circle `CL` + label **Client** + dotted leader line → combobox `Name or email ▾`
  - Row 2: green circle `SE` + label **Sender** + dotted leader → combobox `Name or email ▾`
- Section: **Add more CC recipients** with right-aligned action `🗑 Remove all CC recipients`
  - Input `Name or email`
  - Chips already transferred from the source document: `JD jdoe2@content-mob… ✕` (orange), `JO jonsmith@content-m… ✕` (purple), `JS jsmith.mobbin5@gm… ✕` (green)
- Footer: `Back to templates` (grey, left) / **`Start editing`** (green, right)

### Frame 3 — Client combobox open
Clicking the Client field shows a dropdown of known contacts (each avatar + primary line + grey secondary line, here email on both lines):
- `JD` jdoe2@content-mobbin.com / jdoe2@content-mobbin.com
- `JO` jonsmith@content-mobbin.com / jonsmith@content-mobbin.com
- `JS` jsmith.mobbin5@gmail.com / jsmith.mobbin5@gmail.com
- ➕ **Add new contact** (green)
- `JD` **Assign to me** (partially visible at the clipped bottom edge)

### Frame 4 — Typeahead filtering
User typed `jsmith` into the Client combobox. Filtered results:
- **Jane Smith** — jsmith2@content-mobbin.com (top row, highlighted with solid green background, white text)
- **Jessica Smith** — jsmith.mobbin5@gmail.com
- ➕ **Add jsmith** (create contact from the query)
- `JD` **Assign to me**

### Frame 5 — Client assigned
Client row now shows the selection instead of the combobox: `JS` avatar + **jsmith.mobbin5@gmail.com** (bold line) / jsmith.mobbin5@gmail.com (grey line) + red/pink ✕ to clear. Sender row still an empty `Name or email ▾` combobox. CC chips unchanged.

### Frame 6 — Sender assigned
Sender row filled the same way: `JD` avatar + **jdoe2@content-mobbin.com** / jdoe2@content-mobbin.com + ✕. Both roles resolved; `Start editing` ready.

### Frame 7 — New document opened with transferred data
Clicking **Start editing** lands in a brand-new document editor:
- Title bar: **Website Development Proposal & Agreement** + grey `DOCUMENTS` pill; status `Draft • $0.00 • All documents • Updated less than a minute ago`; avatar strip `JS JD JS` + Manage.
- Canvas header: `Website Development Proposal & Agreement`, **8 pages**.
- Cover page: full-bleed dark industrial photo (rocket/gantry interior); white geometric mountain-peaks logo in a hexagon (top-right); text overlay:
  - `WEBSITE DEVELOPMENT PROPOSAL &`
  - `AGREEMENT`
  - `For`
  - `[Client.Company]` (yellow-highlighted token on the photo)
  - `Created by:` → tokens `Jane` `Doe` `JDMobbin` (outlined variable tokens, values resolved from transferred data)
  - `Prepared for:` → tokens `Jessica` `Smith` `[Client.Company]` (first/last resolved from the assigned Client; company still unresolved)
- Content panel: BLOCKS grid (Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break); `FILLABLE FIELDS FOR` shows **`● Jessica Smith`** (green dot) — the assigned Client role now maps to a concrete person for field placement.

## 3. Exhaustive UI inventory

### "Transfer data to" menu row
Text row + right-aligned ⓘ; sits alone between Collaborate and Convert to Template groups.

### Template picker modal
- Title 20px bold; tab underline green 3px; inactive tab grey.
- Rows: 48px, white on grey panel, file glyph (dog-eared page icon) left, 16px name; hover highlight; click advances immediately (no select+confirm).

### Role assignment modal
| Element | Details |
|---|---|
| Title | `New document: <Template name>` |
| Section heading | `Assign people to roles` (18px) |
| Role rows | colored avatar with 2-letter role abbreviation (`CL` orange, `SE` green) + role name + dotted leader + 380px combobox |
| Combobox | placeholder `Name or email`, caret ▾; opens contact list; supports typeahead |
| Contact option | 32px avatar + bold primary + grey secondary (name/email or email/email) |
| Special options | `+ Add new contact` (green, plus-avatar); `Add <query>` when typing; `JD Assign to me` |
| Selected state | avatar + two-line identity + pink/red ✕ clear button |
| CC section | heading `Add more CC recipients`; right action `Remove all CC recipients` with trash icon; free input + removable chips (avatar, truncated email, ✕) |
| Footer | `Back to templates` (grey ghost) / `Start editing` (solid green) |

## 4. Interaction & motion details
- Three-step wizard inside one modal: pick template → assign roles → create; `Back to templates` returns to step 1 preserving context.
- Data transfer is visible at step 2: the source doc's recipients arrive as CC chips; roles start empty and must be mapped manually (typeahead, create-new, or assign-to-me shortcuts).
- Green-highlighted first suggestion = keyboard-selection default.
- Completion is immediate navigation into the new draft (no toast); variable tokens already substituted wherever the transferred data supplies values ("Jessica" "Smith" resolved; `[Client.Company]` left highlighted as still-unset).

## 5. Visual design notes
- Dotted leader lines visually bind role labels to their comboboxes (form reads like a contract blank).
- Role avatars use role initials (`CL`, `SE`) and distinct hues, converting to real-person avatars once assigned — same chip language as everywhere else.
- Unresolved variables remain yellow-highlighted in the new document, making missing data scannable.

## 6. Data-model implications
- "Transfer data to" = `createDocument(from: template, transfer: {recipients → CC pool, variableValues, senderIdentity})`. The source document is untouched.
- Templates define **roles** (Client, Sender, …); instantiation requires role→person mapping; CCs are unmapped extras.
- Variables namespace by role/entity: `[Client.FirstName] [Client.LastName] [Client.Company]`, plus sender-side values (Jane / Doe / JDMobbin). Transferred values pre-fill matching variable slots in the new document; unmatched ones stay as highlighted tokens.
- Contact directory backs the comboboxes (email-keyed, with display names), supporting inline creation ("Add jsmith" / "Add new contact").
- Field-assignment in the created document targets the mapped person (Content panel shows "Jessica Smith"), confirming role résolution happens at creation time.
