# Flow: Converting document to template (2 frames)

> Source: `pandadoc-flows/Converting-document-to-template/PandaDoc Web Converting document to template 0..1.png`
> Dark "curated by Mobbin" footer band = capture artifact.

## 1. Purpose

Turn an existing document into a reusable **template**. Triggered from the document ⋮ menu ("Convert to Template"); no wizard or confirmation dialog is captured — the very next frame is the newly created template opened in the template editor, where concrete recipients have been generalized into **roles** and template-only tooling (Smart content, "Use this template") appears.

## 2. Frame-by-frame narrative

### Frame 0 — Document menu with "Convert to Template"
Editor for `Agreement 1  JDMobbin Contract` (DOCUMENTS pill, Draft, $0.00, 3 pages, avatars `T5 / JD JS JS`, Manage/Invite/Send). The ⋮ kebab menu is open (identical structure to the Download flow): Settings ›, Workflow, Version history, Resolved comments/suggestions, — Collaborate, — Transfer data to ⓘ, — **Convert to Template**, — Layout setup `US Letter`, Download ›, Print, — Delete. The user clicks **Convert to Template**.

### Frame 1 — Resulting template editor
A new artifact opens with template-mode chrome:
- Breadcrumb/title: `Agreement XXX` (grey) **`JDMobbin Contract template`** (bold) + blue pill **`TEMPLATES`** (the DOCUMENTS pill was grey; TEMPLATES is blue).
- Status line: `$0.00 • 📁 All templates • Updated less than a minute ago` — **no Draft status dot** (templates have no lifecycle status).
- Top-right: `RO` avatar chip + `Manage` (roles manager), green **`Use this template`** primary button (replaces Invite/Send), 💬 comment icon, ⋮ kebab, `? Need help`, JD avatar. No eye/info icons, no Invite.
- Canvas: background is a **dotted grid pattern** (small grey/blue dots) instead of the flat grey of documents — an at-a-glance "you are editing a template" signal. Header: `Agreement XXX  JDMobbin Contract template`, `3 pages`, centered `+`, `…`.
- Page 1 content preserved exactly: black "M" logo, "JDMobbin Web Design Agreement", yellow `[Client Address]` token, YouTube embed.
- Toolbar row identical (`[pages] 1`, `+ Document`, undo/redo) — right side `Editing ▾` selector not visible in this capture.
- Right icon rail: same stack plus a **lightning-bolt icon** (automations) added below the payment `$` icon.
- Content panel changes:
  - BLOCKS grid gains a ninth tile: **Smart content** (icon of branching content) after Table of contents/Page break.
  - `FILLABLE FIELDS FOR` now shows **`● Role 1`** (orange dot) — roles replace concrete people.
  - Field tiles unchanged: Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp.

## 3. Exhaustive UI inventory

### Differences: document editor vs template editor
| Aspect | Document | Template |
|---|---|---|
| Type pill | `DOCUMENTS` (grey) | `TEMPLATES` (blue) |
| Status | `● Draft` + value + folder | value + `All templates` only (no status) |
| Primary action | green `Send ▾` | green `Use this template` |
| Secondary top bar | `Invite`, eye, ⓘ | none of these (only 💬, ⋮) |
| People strip | recipient avatars `T5 / JD JS JS` | role avatar `RO` + Manage |
| Fillable fields target | named person `Jane Doe (you)` | `Role 1` |
| Canvas backdrop | flat light grey | dotted grid |
| Blocks | 8 tiles | 8 + `Smart content` |
| Icon rail | standard | + lightning (automation) icon |

### "Convert to Template" menu row
Plain text row in the data-operations group of the kebab menu, no icon, no chevron, no confirm dialog observed (conversion is immediate; it creates a copy named `<Document name> template`).

## 4. Interaction & motion details
- One-click conversion; the app navigates straight into the created template (name auto-suffixed "template", placeholder prefix "Agreement XXX" where the document had "Agreement 1").
- The original document presumably remains untouched (conversion is additive — creates a template artifact in the Templates library "All templates").
- `Use this template` is the reciprocal action: instantiate a document from the template (see Transferring-document-data flow frames 2–7 for the role-assignment modal it opens).

## 5. Visual design notes
- Mode is communicated redundantly: pill color (blue), dotted canvas, roles instead of people, primary CTA swap — no banner text needed.
- Roles use the same avatar-chip visual language as recipients (`RO` chip, orange dot in the fields selector) so field-assignment UI is unchanged between modes.

## 6. Data-model implications
- Template = separate entity cloned from a document: same block/page content, same fields, but recipient bindings mapped to **roles** (`Role 1`, …) and no lifecycle status/value tracking.
- Template-only capabilities: `Smart content` block (conditional/dynamic content) and automations (lightning icon); documents instantiated from templates re-bind roles → people and start life as Draft.
- Library placement: templates live in `All templates` (parallel folder tree to `All documents`); naming default `<source name> template`.
- Field assignees must therefore support a polymorphic owner: `Recipient | Role`.
