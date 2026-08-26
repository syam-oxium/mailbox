# Flow: Searching content library highlights

Source frames: `pandadoc-flows/Searching-content-library-highlights/PandaDoc Web Searching content library highlights 0..2.png` (3 frames)

## 1. Purpose

The user opens the **Content Library highlights** side panel and runs a search from its search box. The query ("agreement") matches nothing in the highlights set, so the panel shows its **empty/no-results state**. This flow documents the search interaction and the empty-state design.

## 2. Frame-by-frame narrative

### Frame 0 — Baseline: Content panel open
The editor shows "JDMobbin Contract" (2 pages) with the **Content** panel open on the right (the blue "+" rail icon active):
- Top bar: "JDMobbin Contract" + gray "DOCUMENTS" pill; "● Draft · SGD 0.00 · 📁 All documents · Updated less than a minute ago"; right side "+ Invite", green "Send ▾", eye / speech-bubble / ⓘ / ⋮ icons, "? Need help", orange "JD" avatar. (No collaborator cluster in this frame.)
- Toolbar row: pages chip "1", "+ Document", undo/redo; right "✎ Editing ▾".
- Canvas page 1: black "M" logo block, heading "JDMobbin Web Design Agreement", YouTube embed "Going down on a curved hill" (Watch Later / Share / red play / "Watch on YouTube").
- Content panel: "BLOCKS" grid (Text, Image / Video, Table / Pricing table, Quote builder / Table of contents, Page break) then "FILLABLE FIELDS FOR" with the empty recipient search ("🔍 Start typing name or email ▾") and field cards (Text field, Signature / Initials, Date / Checkbox, Radio buttons / Dropdown, Card details / Collect files, Stamp).

### Frame 1 — Highlights panel opened
**User action:** clicked the **library** icon in the right rail (3rd icon — now blue with the vertical active bar).

- Panel header becomes **"Content Library highlights"** + "×".
- Tabs: **"Recent"** (gray) | **"Featured"** (active, dark with underline).
- Search input: 🔍 **"Search..."** placeholder.
- Featured grid (2 columns of item cards, thumbnail + caption):
  - "About us: centered with video" (video still thumbnail)
  - "About us: left align"
  - "About us: small image"
  - "About us: two images bottom"
  - "Advantages: three columns"
  - "Advantages: three columns with icons"
  - (two more cards cropped at the bottom)
- Pinned footer: **"Open Content Library"** (green text button on white bar).
- Top bar now shows the collaborator avatars "JD" "JS" "JS" + "👥 Manage".

### Frame 2 — Search returns no results
**User action:** typed `agreement` into the panel's search box.

- The input shows **"agreement"** (dark text; the field has a focused border).
- The entire card grid is replaced by an **empty state**, vertically centered in the panel:
  - Illustration: black-and-white line drawing of a hand holding a **magnifying glass** with small motion dashes.
  - Message (two lines, centered, gray ~14px): **"No results match this search term. Please try again."**
- The footer "Open Content Library" button is not visible in this state (no results = no footer), and the tabs remain "Recent | Featured" with Featured still active.
- Header shows "Updated 1 minute ago".

## 3. Exhaustive UI inventory

### Content Library highlights panel
| Element | Details |
|---|---|
| Header | "Content Library highlights" + "×" |
| Tabs | "Recent" / "Featured" — active tab dark with underline indicator |
| Search field | bordered rounded input, 🔍 icon left, placeholder "Search..."; live filtering as you type |
| Item grid | 2-col cards: portrait thumbnail (mini page render, 1px border) + centered semibold caption below |
| Captions visible | "About us: centered with video", "About us: left align", "About us: small image", "About us: two images bottom", "Advantages: three columns", "Advantages: three columns with icons" |
| Footer | "Open Content Library" (green text, white pinned bar) — hidden in the no-results state |
| Empty state | line-art magnifying-glass-in-hand illustration + "No results match this search term. Please try again." |

### Global chrome (for completeness)
Same as other flows: top bar (title + DOCUMENTS badge, status line, avatars/Manage when present, + Invite, Send ▾, eye/comment/info/⋮, ? Need help, JD avatar), toolbar (pages "1", + Document, undo/redo, "✎ Editing ▾"), right rail (blue "+", people, library [active], variables, palette, form, link, blocks icons), floating chat bubble bottom-right with "×".

## 4. Interaction & motion details

- Search is scoped to the currently visible collection (Featured tab here); typing filters immediately — no submit button or Enter needed (the third frame is reached simply by having text in the box).
- The no-results state swaps the entire scroll area (grid + footer) for the illustration/message; clearing the input restores the grid.
- Tabs and search co-exist: the query applies within the active tab's item set; switching tabs would re-run the filter against the other set.
- The panel keeps its identity while searching (header/tabs stay), so the user can recover without navigation.

## 5. Visual design notes

- Empty-state illustration is monochrome line art (consistent with PandaDoc's illustration style), roughly 160px wide, centered with ~24px gap above the message.
- Message text is two centered lines, mid-gray, regular weight — no CTA button in the empty state (recovery = edit the query), keeping it low-pressure.
- The focused search field shows a subtle darker border; text is standard dark ~14px.
- Featured grid identical to the "Adding items from content library" flow (see that doc for card/selection styling).

## 6. Data-model implications

- Highlights search is a client-side (or fast server) name-based filter over the highlight collections; "agreement" matching nothing shows the sets are small curated lists, not a full-library search (the full library search — with #tags — lives in the Content Library modal).
- Collections: `recent` (per-user usage history) and `featured` (workspace/vendor curated) — each a list of library-item references with name + thumbnail.
- The empty state needs no extra data — purely a UI branch on `results.length === 0 && query !== ""`.
