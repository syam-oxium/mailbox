# Flow: Document info (4 frames)

Source folder: `pandadoc-flows/Document-info/` — files `PandaDoc Web Document info 0.png` … `3.png`

## 1. Purpose

From the document editor, the user opens the **Info** side panel (ⓘ) and walks its three tabs: **Details** (owner/created/company), **Latest activity** (audit trail), and **Settings** (expiration, auto reminders, renewal, sequence, recipient language, tags). Demonstrates document metadata, the activity log, and per-document lifecycle settings.

## 2. Frame-by-frame narrative

### Frame 0 — Editor baseline ("JDMobbin Contract")
- Editor for "**JDMobbin Contract**" + grey `DOCUMENTS` badge; status "◦ Draft • SGD 0.00 • 📁 All documents • Updated less than a minute ago".
- Top-right: "+👤 Invite", green "**Send ▾**", eye, comment bubble, ⓘ, ⋮, "? Need help", JD avatar (no recipient chips yet).
- Toolbar: pages "1", "+ Document", undo/redo; "✏ Editing ▾" right.
- Canvas: doc title "JDMobbin Contract", "**2 pages**", + and … controls. Content: a black square logo image block (white geometric "M"), heading "**JDMobbin Web Design Agreement**", and an embedded **YouTube video block** — player frame titled "Going down on a curved hill" with uploader avatar, "Watch Later" (clock) and "Share" (arrow) chips, big red-white play button, "Watch on YouTube" badge bottom-left.
- Right: Content panel open (BLOCKS grid: Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break; FILLABLE FIELDS FOR with "🔍 Start typing name or email ▾"; field tiles Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp). Left vertical tool rail. Chat FAB.

### Frame 1 — Info panel, "Details" tab
- User clicked **ⓘ**. The right-hand Content panel is replaced by the **Info** panel (~370px): header "ⓘ **Info**".
- Panel header block: a small **live thumbnail** of page 1 (bordered, ~110×150px) at left; to the right the document name "**JDMobbin Contract**" (bold) and status line "◦ Draft" (grey dot).
- Tab bar: **Details** (active — dark text + green underline) | **Latest activity** | **Settings**.
- Details content, stacked label/value pairs (labels grey uppercase 11px; values dark 15px):
  - "OWNER" → "Jane Doe"
  - "CREATED" → "April 22nd, 2024"
  - "COMPANY" → "Not available"
- Simultaneously the top bar now shows recipient chips: "**T5** / JD JS JS" + "👥 Manage" — between frames the document gained recipients and 3 pages ("3 pages" now under the canvas title; a `[Client Address]` yellow token appears under the heading). The "T5" chip appears to be a sender/team chip separated by a "/" from the three recipients.
- Left tool rail now shows an additional active green "$" icon (pricing/value tool) among the icons.

### Frame 2 — "Latest activity" tab
- User clicked **Latest activity**. Tab underline moves there.
- Content: group label "TODAY" (grey uppercase), then a vertical activity feed, each row = JD avatar (28px) + rich text + grey relative timestamp:
  1. "**Jane Doe** commented privately in cha…" — "1 minute ago" (text clipped by panel edge; likely "in chat")
  2. "**Jane Doe** marked comment thread as resolved" — "about 2 hours ago"
  3. "**Jane Doe** commented privately" — "about 2 hours ago"
  4. "**Jane Doe** created this document" — "about 5 hours ago"
- Actor name bold; verbs plain; no icons other than avatars.

### Frame 3 — "Settings" tab
- User clicked **Settings**. Content is a stack of setting groups, each with a grey uppercase label, a value/summary line, separated by hairlines:
  - "EXPIRATION" → "Expire sent document in 60 days." + secondary grey line "If sent today, it will expire on Jun 21, 2024"
  - "AUTO REMINDERS" → "No auto reminders will be sent."
  - "RENEWAL" → "No renewal set"
  - "DOCUMENT SEQUENCE" → "No sequence applied"
  - "RECIPIENT VIEW LANGUAGE" → "English (United States)"
  - "TAGS" → a search-style input "🔍 Add a tag" (underline input with magnifier) + empty-state line "No tags yet"
- Rows read as click-to-edit summaries (no visible toggles in this state).

## 3. Exhaustive UI inventory

### Info panel frame
- Header: ⓘ icon + "Info" (bold 16px). Sits in the same right-panel slot as Content — panels are mutually exclusive, toggled from the top-bar icons / tool rail.
- Document identity block: page-1 thumbnail (auto-generated), name, status dot + word.
- Tabs: "Details", "Latest activity", "Settings" — 15px, active = bold + 3px green underline; inactive grey-dark.

### Details tab fields
- OWNER (person), CREATED (long-form date "April 22nd, 2024"), COMPANY ("Not available" placeholder when unset).

### Latest activity tab
- Date bucket labels ("TODAY"); feed rows: avatar, "**Actor** verb-phrase object", relative timestamp on its own line ("1 minute ago", "about 2 hours ago", "about 5 hours ago"). Verb phrases observed: "commented privately", "marked comment thread as resolved", "created this document".

### Settings tab groups (verbatim)
- EXPIRATION: "Expire sent document in 60 days." / "If sent today, it will expire on Jun 21, 2024"
- AUTO REMINDERS: "No auto reminders will be sent."
- RENEWAL: "No renewal set"
- DOCUMENT SEQUENCE: "No sequence applied"
- RECIPIENT VIEW LANGUAGE: "English (United States)"
- TAGS: input placeholder "Add a tag"; empty state "No tags yet"

### Editor content blocks seen
- Image block (uploaded logo, square, no frame), Text heading block, Video block (YouTube embed with native player chrome), variable token "[Client Address]" (yellow highlight box).

### Top-bar recipient cluster (frames 1–3)
- "T5" grey chip, a "/" separator, then JD (orange), JS (olive), JS (grey) chips, then "👥 Manage" pill — supports the notion of sender/team + ordered recipients; "Manage" opens recipient management.

## 4. Interaction & motion details
- ⓘ toggles the Info panel into the right rail slot (replacing Content; the vertical tool rail stays).
- Tabs switch content in place; active tab gets the green underline.
- Thumbnail reflects live page 1 rendering.
- Activity feed is passive/read-only; timestamps are relative and freshen over time.
- Settings rows summarize current config; editing presumably drills in on click (not captured).
- The YouTube block is interactive inside the editor (hover shows player chrome).

## 5. Visual design notes
- Info panel typography: label 11px uppercase grey letter-spaced; value 15px near-black; groups spaced ~24px with hairline dividers.
- Tab underline = same green as global active states; 2–3px thick, flush to a hairline that spans the panel.
- Activity avatars reuse the roster color coding (JD = salmon).
- The panel keeps the document visible — metadata never obscures the canvas (side panel, not modal).

## 6. Data-model implications
- **Document metadata**: owner, createdAt, company (nullable — CRM association), thumbnail, status, currency/value, pages.
- **Audit log**: append-only events {actor, verb, object, visibility (privately), timestamp}; verbs include create, comment (private vs public), resolve-thread — comments have thread + resolved state.
- **Per-document settings**:
  - Expiration policy: days-after-send (default 60) with computed expiry date preview.
  - Auto reminders: schedule (off by default).
  - Renewal: renewal date/config (unset default).
  - Document sequence: ordered signing/routing sequence (unset default).
  - Recipient view language: locale for recipient-facing UI.
  - Tags: free-form labels, many-to-many, searchable ("Add a tag" search-select).
- **Recipients vs collaborators**: chips separated by "/" hint at sender/team member vs recipients distinction; "Manage" implies a roster editor.
- Content model additionally supports embedded media (YouTube video URL block) and image blocks alongside variables.
