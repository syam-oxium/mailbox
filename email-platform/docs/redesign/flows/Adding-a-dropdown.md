# PandaDoc Web — Flow: Adding a dropdown (6 frames)

Source frames: `pandadoc-flows/Adding-a-dropdown/PandaDoc Web Adding a dropdown 0..5.png`
("curated by Mobbin" footer = capture watermark, not UI.)

## 1. Purpose

The user drags a **Dropdown** field onto the page under the Yes/No radio group, opens its properties panel, and populates its option list ("Dropdown items") by typing values (option1, option2, option3) into the inline "Item value" input. Documents the dropdown properties panel including PLACEHOLDER, Mask field value, and the copy-and-link info box.

## 2. Frame-by-frame narrative

### Frame 0 — Drag begins
- Baseline canvas: Value 1 text field, JD initials, Jane Doe signature, checkboxes (1st checked), green Yes/No radio group (deselected). Panel = Content, recipient `● Jane Doe (you) ▾`.
- The **Dropdown palette tile is grayed** (drag started) and the page shows the light block outlines (drag-time x-ray). No ghost on the page yet.

### Frame 1 — Drop ghost visible
- The **dropdown ghost** appears under the radio group: a rounded rectangle (~205×32 px) with light-green tint, text **"Please select..."** and a **▾ caret** at the right end. Dropdown tile still grayed; outlines still visible.

### Frame 2 — Dropped & selected
- Drop complete: the dropdown renders with **orange 2px border**, white fill, gray text **"Please select..."**, right-aligned ▾ caret, and a circular resize handle at bottom-right.
- Floating toolbar above it: **`15`** | **`● Jane D.`** | **⚡** | **⧉ duplicate** | **🔗 link** | **☰ properties** | **🗑 delete** (dropdown gets the full set: font-size chip, rule lightning, and copy-and-link chain).
- Panel is still "Content"; block outlines gone. Field auto-assigned to Jane (orange).

### Frame 3 — Properties panel opened ("Dropdown")
- Right panel now the **Dropdown properties panel**. Header: small **orange dropdown icon** (box with ▼) + title **"Dropdown"**, X at right. Content top→bottom (verbatim labels):
  - **RECIPIENT** — `JD` avatar, **"Jane Doe"** bold + **"Signer"** orange, **"jdoe2@content-mobbin.com"**, caret ▾.
  - **PLACEHOLDER** — underlined text input containing **"Please select..."** (this is the on-page prompt text; editable).
  - **DROPDOWN ITEMS** — underlined input with gray placeholder **"Item value"** and a **green ＋** at the right end (add item). List empty so far.
  - **CONDITIONAL LOGIC** + orange **"NEW"** badge — **`+ Add a rule`** button.
  - **SETTINGS** — ✅ **"Required"** (checked, green); ⬜ **"Mask field value"** (unchecked) — masks the chosen value like a password/PII field.
  - **FILLED FIELD** — row **"Text color"** with **black circular swatch**.
  - **FIELD ID** — input **"Dropdown1"**.
  - Gray info card: **"Fields sharing the same field ID will be linked and autofilled. Learn more ↗"** and a white bordered button **"🔗 Copy and link field"** (green chain icon + green text).
  - **MERGE FIELD ⓘ** (bottom, partially cut).
- Cause: user clicked ☰ in the field toolbar.

### Frame 4 — Typing the first item
- In DROPDOWN ITEMS the input now contains **"option1"** with a text cursor (green ＋ still at right). Nothing else changed.
- Cause: user clicked the "Item value" input and typed.

### Frame 5 — Three items added
- DROPDOWN ITEMS now lists three rows — **"option1"**, **"option2"**, **"option3"** — each with a **red/orange ⊖ remove** icon at the right; below them a fresh empty **"Item value"** input with the green ＋.
- Panel scrolled slightly; the on-page dropdown still shows the placeholder "Please select..." (items only appear in the signer-side menu).
- Cause: user pressed Enter / clicked ＋ after each typed value.

## 3. Exhaustive UI inventory

Standard chrome per Adding-a-signature.md §3. Flow-specific:

- **Dropdown (on page)**: single-line control, placeholder text left, ▾ caret right, orange border when assigned/selected, resize handle bottom-right; ghost = light-green tint of the same.
- **Dropdown toolbar**: `15 | ● Jane D. | ⚡ | ⧉ | 🔗 | ☰ | 🗑` (the most complete toolbar of the batch).
- **Dropdown properties panel** (verbatim inventory in frame 3): RECIPIENT / PLACEHOLDER / DROPDOWN ITEMS (+ item rows with ⊖) / CONDITIONAL LOGIC(NEW) + Add a rule / SETTINGS (Required, Mask field value) / FILLED FIELD (Text color swatch) / FIELD ID (Dropdown1) / link-autofill info card with "Copy and link field" button / MERGE FIELD ⓘ. (ACTIONS Duplicate/Delete follow further down, as on other field panels.)

## 4. Interaction & motion details

- Same drag→x-ray→ghost→drop→selected pipeline; field auto-assigned to the active palette recipient.
- Item entry is an **inline add-row pattern**: type in "Item value", commit (Enter/＋) → row moves up into the list with a remove ⊖, and the input clears for the next entry. Contrast with radio's "+ Add option" button-then-edit pattern.
- PLACEHOLDER edits change the on-page prompt text live.
- "Copy and link field" duplicates the field bound to the same `fieldId` so multiple placements autofill together.
- Signer-side behavior implied: clicking the field opens a menu of the item values; selection replaces the placeholder.

## 5. Visual design notes

- Dropdown ghost/placeholder text is gray italic-feeling regular type ~15px; caret is a small solid ▾.
- The properties panel reuses the exact section styling of the radio panel (uppercase gray labels, underline inputs, white bordered green-content buttons, orange NEW badge).
- Info card: light gray fill, centered small text, bold "Learn more" with external-link glyph.
- Remove icons (⊖) are the same red-orange minus-in-circle used in the radio option list.

## 6. Data-model implications

- **Dropdown field**: `{ type: dropdown, assignee, placeholder ("Please select..."), items: [string], selectedValue?, required: bool, maskValue: bool, textColor, fontSize (15), fieldId ("Dropdown1"), mergeField?, conditionalRules[], linkedGroup?, position, size, page }`.
- Items are a flat ordered list of strings, editable only in the panel (no on-canvas item editing, unlike radio).
- `maskValue` is dropdown-specific in this batch (privacy masking of the filled value).
- `fieldId` powers both linking/autofill and conditional-rule references; auto-generated as `<Type><n>` ("Dropdown1", "RadioButtons1").
- Placeholder is presentation-only and distinct from value/items.
