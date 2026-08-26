# Flow: Deleting a theme (7 frames)

Source folder: `pandadoc-flows/Deleting-a-theme/` — frames `PandaDoc Web Deleting a theme 0.png` … `6.png`.

## 1. Purpose

From the **Themes** list in the Design panel, the user deletes a custom saved theme ("JDMobbin Theme") via the theme card's kebab (⋮) menu → **Delete**, confirms in a destructive-action dialog, and the theme disappears from the list. Key product rule (stated verbatim in the dialog): deleting a theme does NOT restyle documents that use it — "its styles will remain applied to documents" — and the deletion "cannot be undone."

## 2. Frame-by-frame narrative

### Frame 0 — Themes list (earlier state, before custom theme exists)
- The right panel shows the **Themes** list view: header with back chevron ‹, title **"Themes"**, `×`; a **"Search..."** input (focused); a **"Create new"** full-width button; then theme cards: **"Basic"** (subtitle **"Changes made"**, green selected outline, black "Aa" preview), **"Classic"** (red serif "AA" preview), **"Modern"** (blue "Aa" preview).
- Canvas: "JDMobbin Contract", **2 pages**, meta "Draft • SGD 0.00", black title "JDMobbin Web Design Agreement" on two lines, `[Client Address]` yellow token, YouTube video block. This frame establishes the pre-custom-theme baseline (matching the earlier Changing/Saving sessions).

### Frame 1 — Themes list now contains "JDMobbin Theme"
- Later session state: meta reads "Draft • $0.00", **3 pages**, top-bar avatars now "T5 / JD JS JS", and the icon rail includes the green **$** (payments) icon. The title renders on one line.
- Theme card list (top→bottom): **"Basic"** — now WITHOUT "Changes made" and carrying the green current-theme outline; **"JDMobbin Theme"** (black "Aa" preview) — the custom theme created in the Saving-a-theme flow; **"Classic"**; **"Modern"**.
- Note: the document is back on "Basic" as its current theme here (Basic outlined), while "JDMobbin Theme" exists as a workspace theme.

### Frame 2 — Kebab appears on the custom theme card
- **User action:** hovered the "JDMobbin Theme" card.
- A **kebab (⋮)** icon button fades in at the card's top-right (same position as on the current-theme card in the Design root). Nothing else changes.
- Implication: per-theme actions are hover-revealed on list cards; built-in themes may not expose Delete (no kebab visible on Basic/Classic/Modern in these frames — only the custom theme shows one in this flow).

### Frame 3 — Kebab menu open: "Save as new" / "Delete"
- **User action:** clicked the ⋮ on "JDMobbin Theme".
- A small white dropdown menu opens anchored to the kebab, overlapping the card's preview:
  1. **"Save as new"** — share/duplicate-style icon (gray) + label in dark text.
  2. **"Delete"** — trash-can icon + label (rendered in default dark text in this frame).
- Menu: white, rounded, shadow; items ~40px tall with left icons.

### Frame 4 — "Delete" item hover state
- **User action:** moved the pointer over "Delete".
- The **"Delete"** row is now highlighted with light-gray background and its icon+label turn **red** (destructive-action styling on hover). "Save as new" is unhovered/normal.
- Everything else identical to frame 3.

### Frame 5 — "Delete theme?" confirmation dialog
- **User action:** clicked **"Delete"**.
- A floating confirmation card appears (white, rounded, shadow), overlapping the panel/canvas boundary at the top-right region:
  - Title: **"Delete theme?"** (bold) with `×` close top-right.
  - Body: **"If you delete this theme, its styles will remain applied to documents. This action cannot be undone."**
  - Footer: **"Cancel"** (gray secondary, left) and **"Delete"** (solid **red** destructive primary, right — the only red primary button in these flows).
- Top-bar timestamp reads "Updated 1 minute ago". Behind the dialog the themes list is partially covered (Basic card's preview hidden by the dialog).

### Frame 6 — Theme removed from the list
- **User action:** clicked **"Delete"** in the dialog.
- The dialog closes. The Themes list now shows only **Basic** (green outline, current), **Classic**, **Modern** — "JDMobbin Theme" is gone.
- The document canvas is completely unchanged (title styling identical), demonstrating the stated rule that deletion does not alter documents already styled by the theme.
- Timestamp: "Updated 27 minutes ago" (capture gap). No success toast is visible in this frame (either none is shown or it had elapsed).

## 3. Exhaustive UI inventory

### Themes list panel (all frames)
- Header row: back chevron **‹** (left), centered title **"Themes"**, close **×** (right).
- **Search input**: magnifier icon + placeholder **"Search..."**, full width, light border.
- **"Create new"** button: full width, white bg, 1px border, green semibold label.
- **Theme cards** (vertical stack, ~16px gaps): white, 1px gray border, ~6px radius; name top-left bold ~16px; optional gray subtitle ("Changes made"); typography preview ("Aa"/"AA" ~40px in theme heading style + 2–3 horizontal rule strokes); **green outline** on the currently applied theme; hover reveals per-card actions (kebab ⋮ for saved custom themes; Apply button for non-current themes per the Changing-theme flow).
- Cards present: **Basic**, **JDMobbin Theme** (frames 1–5 only), **Classic**, **Modern**.

### Kebab dropdown (frames 3–4)
- Items with left icons:
  - **"Save as new"** (duplicate/share glyph).
  - **"Delete"** (trash glyph) — hover: light-gray row bg, red icon + red text.

### Confirmation dialog (frame 5)
- Title **"Delete theme?"**; `×`.
- Body copy (verbatim): **"If you delete this theme, its styles will remain applied to documents. This action cannot be undone."**
- Buttons: **Cancel** (light-gray fill) / **Delete** (red fill `#C4351F`-ish, white text).

### Persistent chrome (same as sibling flows)
- Top bar: ☰, "JDMobbin Contract" + "DOCUMENTS" chip; meta "Draft • $0.00 • All documents • Updated …"; avatars T5 / JD JS JS; "Manage"; "+ Invite"; green "Send ▾"; eye / comment / info / ⋮ icons; "? Need help"; JD avatar.
- Sub-bar: pages icon "1", "+ Document", undo/redo, "Editing ▾".
- Canvas header: "JDMobbin Contract", "2 pages" (frame 0) / "3 pages" (frames 1–6), center +, right ….
- Icon rail: + (blue), people, variables, fields, **palette (active)**, form/sig icon, green **$** (frames 1–6), link, apps grid.
- Floating chat bubble (dark green) bottom-right with dismiss ×.
- Document body: black logo tile, H1 "JDMobbin Web Design Agreement", `[Client Address]` token, YouTube block "Going down a curved hill" / "Watch Later" / "Share" / "Watch on YouTube".

## 4. Interaction & motion details

- Delete lives behind a hover-revealed **kebab menu on the theme card** in the Themes list (not in the Design root; the root card's kebab offers the same menu for the current theme).
- Menu items show hover states; the destructive item switches to red on hover before click.
- Clicking Delete opens a **confirmation dialog** with an explicit irreversibility warning; Cancel/× aborts.
- On confirm: dialog closes, card is removed from the list in place (no page reload); currently-applied documents keep their styles (theme becomes an orphaned/embedded style set).
- No undo affordance and no toast observed after delete.

## 5. Visual design notes

- Destructive pattern: neutral menu item → red on hover → red confirm button in dialog. Red appears nowhere else in the panel system.
- Dialogs in this system are floating anchored cards (not full-screen modals with dark scrims), ~420px wide, 24px padding, title 18–20px semibold, body 14–15px gray-700, buttons right/left-split.
- Theme cards keep a constant layout so the list reflows smoothly when a card is removed.
- The current theme's green outline is the only "selected" signal in the list; built-in themes show no kebab, custom ones do — capability is conveyed purely by affordance visibility.

## 6. Data-model implications

- Themes are **workspace-scoped entities**; documents reference them but also **denormalize/embed the resolved styles**, since deleting a theme leaves documents rendering identically ("styles will remain applied"). I.e., the document stores a full style snapshot; the theme reference is for syncing/editing convenience.
- Hard delete, no soft-delete/undo (explicit "cannot be undone").
- Built-in themes (Basic/Classic/Modern) are non-deletable system records; only user-created themes expose Save as new + Delete via kebab.
- "Save as new" on a card = duplicate that theme (same create-theme modal path as the Design root's Save as new).
- Current-theme pointer per document (`themeId`) is independent of theme lifecycle; deleting a theme that is the current theme of some document presumably leaves that document with embedded styles (and likely "Changes made"-like detached state).
