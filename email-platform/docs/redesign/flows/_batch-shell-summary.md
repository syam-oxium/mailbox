# Batch shell summary — common chrome across Home / Creating-a-document / Importing-a-file / Discarding-a-file / Connecting-to-Google-Drive / Switching-view / Document-info

This file consolidates the recurring structure so the rebuild team can implement shared components once. (Note: the dark bottom strip "pd PandaDoc … curated by Mobbin" in every screenshot is Mobbin gallery framing, not product UI.)

## 1. Overall app layout

Three top-level surface types appear across the seven flows:

1. **Shell pages** (Home): persistent left sidebar (~335px) + main content + optional right rail (~360px). App background near-white `#fafaf8`; content on white cards with hairline borders `#e6e5e1`.
2. **Document editor**: full-width workspace with its own two-row top chrome, a grey canvas (`#f0efec`) holding white letter pages, a slim right-hand vertical tool rail (~56px) and one swappable right panel (~350–370px) — "Content" or "Info" occupy the same slot. The global sidebar is hidden here; a hamburger reopens it as an overlay drawer.
3. **Full-screen wizard modal** ("Create a document"): a white sheet over the previous screen with a centered 3-step stepper, its own left rail, and a swappable main pane. Everything about creating/importing happens inside it.

A dismissible pale-yellow **trial banner** ("Your PandaDoc trial ends in N days. Start your subscription today") can render above any surface, including the editor and behind modals.

A dark-green circular **chat FAB** (with a small × to dismiss) floats bottom-right on nearly every screen.

## 2. Global navigation structure

Left sidebar (pinned on shell pages; overlay drawer from the editor's hamburger):
- Workspace switcher: "pd" logo + workspace name ("JDMobbin") + caret; « collapse control.
- **+ Create new…** (green, the sidebar's primary action) → opens the create wizard.
- Core: **Home**, **Inbox**, **Reports** (lockable behind plan).
- **APPS**: **Documents** (accordion → My documents, Templates, Content library, Catalog, Forms), **Automations**, **Dev Center** (shell rail only), **Contacts**.
- **EXPLORE**: **Marketplace**, **Template gallery**.
- Bottom: **Invite people**, current user row (avatar + name + … menu).
- Active item = white/grey pill + bold label; sub-item active = light-grey fill.

Home header adds sub-tabs **Overview | Team dashboard**, a **Search** button, and a **?** help menu (Help Center, Learning Academy, Forums, Video tutorials, Live chat, Submit a request, My requests, System status, Product updates, Submit product idea, Cookie preferences, App/Play store badges).

## 3. Document list views (Home)

- **Status tab carousel** above the list: Drafts, Actions required, Waiting for others, Declined, Completed, Suggested edits — each "Label + N documents" with an icon; scrolled with ‹ › chevrons; a filter (sliders) button at the end; active tab renders as a raised white card fused to the table.
- **Table columns**: Title (file icon + bold name + "by <owner>"), Status (dot + word; grey Draft, green Completed), Recipients (overlapping initial-avatars, "+N" overflow, or "No recipients"), Status updated (date), Last action ("<verb> by <actor>" + date).
- **Date-bucket group headers**: TODAY / YESTERDAY / LAST WEEK.
- **Recipients hover popover**: "TO SIGN" header + rows "Name **Signer** / not viewed yet".
- **Right rail**: "Get started" onboarding checklist (blue check badges, struck-through completed items, numbered pending items), trial countdown + progress + "Pay now", and a **Timeline** feed of per-document cards (name, owner, status + money value, event rows, green "completed by all recipients" banner).

## 4. The create/import pipeline (one wizard, many sources)

Stepper: **Get started → Add recipients → Review content** (green dot = current, ✓ = done). ✕ closes; from step 2 a "← Back" appears.

- **Get started** pane is driven by a left rail:
  - Libraries: Quick access / My templates / Shared with me (empty state: black-blob illustration + "Your library is empty").
  - **Import From**: Local file, Google Drive, Dropbox, OneDrive, Box. Local file = dashed dropzone + "Select files"; supported: **PDF, Word, PowerPoint, JPG, PNG**; ".docx converts into an editable PandaDoc". Cloud sources show a connect state (brand-colored OAuth button, "We will open a new page…") then an embedded file browser (My Files / Shared with me / Starred / Team drives / Search; TITLE + SIZE columns).
  - **Template Gallery ✦**: Featured, Community Gallery, Presentations + "More ˅" expanding into categories (Agreements, Brief Templates, Business plans, Car, Construction, Consulting, Contracts, …).
  - Template collection has a **grid/list view toggle**; pseudo-items "Blank document" and "New Template" lead the collection.
- **Uploading**: filename + "Uploading…" + Cancel; on success auto-advance with a cleaned-up suggested document name.
- **Add recipients**: "Document name *" (required, prefilled), repeatable orange-accented "Add recipient" cards ("Start typing name, email or group"), "Add recipient" adder, **Skip** / **Continue**.
- **Closing with dirty state** raises an anchored confirmation popover — "Discard dialog?" / "If you do, you'll lose the documents and data you've added." / Cancel + red **Discard** — discarding returns to the prior context and deletes the pending upload.
- Landing: the editor, with a skeleton + "Connecting…" toast during provisioning; empty docs get a dashed "Text" quick-drop target, helper copy, and a bottom "Content Library › Get started" starter-page carousel with Upload.

## 5. Document editor chrome (recurring)

- Row 1: hamburger; title + `DOCUMENTS` badge; status line "◦ Draft • <currency amount> • 📁 All documents • Updated X ago". Right: recipient chips + "Manage", "+ Invite", green **Send ▾**, eye / comment / ⓘ / ⋮ icons, "? Need help", user avatar.
- Row 2: page count, "+ Document", undo/redo; "✏ Editing ▾" mode pill on the right.
- Canvas: doc title + "N pages" + centered "+" and "…" controls; white pages; section labels (e.g. "UPLOADED") as grey uppercase bands; variable tokens as yellow-highlight boxes ("[Client.Company]", "[Client Address]").
- Right vertical tool rail: Content (+, blue when active), Recipients, approvals, variables, design/palette, fields, attachments, apps, $-pricing — each opens/swaps the right panel.
- **Content panel**: "BLOCKS" (Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break) + "FILLABLE FIELDS FOR <recipient selector>" (Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp) — field tiles warm-tinted, block tiles neutral.
- **Info panel** (ⓘ): thumbnail + name + status; tabs **Details** (Owner / Created / Company), **Latest activity** (avatar feed: created, commented privately, marked thread resolved, with relative times), **Settings** (Expiration "Expire sent document in 60 days" + computed date, Auto reminders, Renewal, Document sequence, Recipient view language, Tags with "Add a tag").

## 6. Recurring components & tokens

- **Buttons**: primary solid green / white text; secondary grey fill; destructive red fill; tertiary bordered-white with green icon+label ("Select files", "Upload"); pill buttons with icons ("+ Invite", "Manage").
- **Avatars**: 24–28px circles, 2-letter initials, pastel fills (salmon JD, olive JS), "+N" overflow chip; stacks overlap ~30%.
- **Status dots**: grey = Draft, green = Completed; status word follows the dot.
- **Popovers**: white, 8px radius, medium shadow, anchored (TO SIGN hover card; Discard confirmation; Help menu).
- **Empty states**: black line-art/blob illustration + one bold caption ("Your library is empty").
- **Toasts**: charcoal pill, white text ("Connecting…"), bottom-center of canvas.
- **Inputs**: bordered 44px rounded fields for primary values; quiet underline inputs inside cards ("Start typing name, email or group", "Add a tag"); red asterisk for required.
- **Uppercase micro-labels** (11px, letter-spaced grey) everywhere: APPS/EXPLORE, BLOCKS, FILLABLE FIELDS FOR, TO SIGN, TODAY/YESTERDAY/LAST WEEK, OWNER/CREATED/COMPANY, EXPIRATION/TAGS, UPLOADED, TITLE/SIZE.
- **Typography**: Graphik-like humanist sans; H1 ~30px (wizard) / 22px (pages); body 14–15px; metadata 12–13px grey.
- **Color system**: brand green ≈ #1f7a52 (CTAs, active tabs, links, success banners); yellow trial banner; orange accent bar = required/attention; red = destructive; Google blue reserved for the Google OAuth CTA; token yellow highlight for variables.

## 7. Data-model backbone implied by the batch

- **Document**: name, owner, status {Draft, Actions required, Waiting for others, Declined, Completed, Suggested edits}, currency+value, folder, pages/sections/blocks, createdAt/updatedAt, expiration/reminders/renewal/sequence/language/tags settings, thumbnail.
- **Recipient**: person or group, role (Signer), order, viewed state; fillable fields are owned by a recipient.
- **Blocks vs fields**: content blocks (8 types) vs recipient-bound fillable fields (10 types); variables as a third primitive.
- **Creation sources**: blank | template (mine/shared/gallery/community) | imported file (local + 4 cloud providers); one conversion pipeline, provisional until wizard completion (discardable).
- **Activity/audit events** power both the Home Timeline and the per-document Latest activity tab.
- **Workspace**: multi-workspace switcher, invites, plan gating (Reports lock), trial subscription state.
