# Flow: Changing currency (4 frames)

Source folder: `pandadoc-flows/Changing-currency/` — frames `PandaDoc Web Changing currency 0.png` … `3.png`.

## 1. Purpose

The user opens the **Document value** panel and changes the document's currency from **SGD (Singapore dollars)** to **USD (US dollars)** using the CURRENCY dropdown. The document-value amount shown in the top bar and in the panel switches from "SGD 0.00" to "$0.00", and a policy note appears warning that the currency must match the workspace's default currency for Dashboard/Reporting display. The panel also exposes the value SOURCE (custom amount vs. document total) and the `Document.Value` variable.

## 2. Frame-by-frame narrative

### Frame 0 — Starting state: page 2 of the document, Content panel open
- The canvas is scrolled to a later page (page 2/3) of "JDMobbin Contract" that showcases fillable fields on the page:
  - Blue H2 **"Document subtitle"** (Modern-blue heading styling).
  - A bordered **text field** containing **"Value 1"** (green focus-style outline).
  - An **"Initials"** field box (tan/olive dashed-style bordered box, label centered, olive text).
  - A **"Signature"** field box (same tan style, pen icon + "Signature").
  - Two **checkboxes** (first checked, second unchecked, green check styling).
  - **Radio buttons**: green-filled selected **"Yes"** and empty **"No"** with labels.
  - A **dropdown field** reading **"Please select..."** with caret (olive-green text/border).
  - A **"Click to upload a ..."** collect-files button (upload glyph, truncated label, olive-green).
  - Two-column footer block: left **"Created by:"** over inline variable tokens **"Jane"**, **"Doe"**, **"JDMobbin"** (each in its own faint yellow token box); right **"Prepared for:"** over yellow-highlighted tokens **"[Client.FirstName] [Client.LastName]"** and **"[Client.Company]"**.
- Below the page: a gray strip labeled **"ATTACHMENT"** with center `+`; then an attachment row card: paperclip icon + **"Dummy Data - Oceania Fisherman - Data.xlsx"** (bold) with size **"47 KB"** beneath; a trailing `+` under it (add another section/page).
- Right panel: the standard **Content** panel (BLOCKS grid: Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break; FILLABLE FIELDS FOR + "Start typing name or email" select; field tiles Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp).
- Top-bar meta: "Draft • **SGD 0.00** • All documents • Updated 32 minutes ago". Avatars JD/JS/JS (no T5 in this session), "Manage", "+ Invite", "Send ▾".

### Frame 1 — "Document value" panel open
- **User action:** clicked the document-value amount ("SGD 0.00") in the top bar (the affordance for opening value settings).
- The right panel now shows **"Document value"** (header + `×`; the icon rail is hidden while this panel is open). Contents:
  - Intro copy: **"Use this to track and report on document value. Set it to the total of any/all pricing table(s) or enter a custom amount."**
  - **CURRENCY** label → full-width select: **"SGD"** (dark) + **"Singapore dollars"** (gray) + caret.
  - **SOURCE** label → radio group:
    - ○ **"Custom amount"** (unselected)
    - ● **"Document total"** (selected, green fill)
  - A pale-yellow callout: **"Add quote or pricing table in the document. Go to content block builder"** — the last phrase is a green link.
  - A light-gray summary row: left **"Document value"**, right bold **"SGD 0.00"**.
  - **VARIABLE** label → row **"Document.Value"** with a copy/insert icon button at far right (square-with-plus glyph).
- Canvas unchanged.

### Frame 2 — Currency dropdown open
- **User action:** clicked the CURRENCY select.
- A tall dropdown list opens below it (white, shadow, scrollable), each row "CODE (dark, left) + currency name (gray)":
  1. **SGD  Singapore dollars** (highlighted light-gray as current/hover)
  2. **USD  US dollars**
  3. **EUR  Euros**
  4. **AUD  Australian dollars**
  5. **GBP  British pounds sterling**
  6. **AED  UAE dirhams**
  7. **AFN  Afghan Afghanis**
  8. **ALL  Albanian lekë**
  9. **AMD  Armenian drams**
  10. **ANG  Netherlands Antillean guilders**
- Ordering: a short pinned list of popular currencies (SGD current, USD, EUR, AUD, GBP) followed by the full alphabetical ISO list (AED, AFN, ALL, AMD, ANG, …). The rest of the panel (SOURCE etc.) is covered by the list.

### Frame 3 — USD selected
- **User action:** clicked **"USD  US dollars"**.
- The dropdown closes. CURRENCY select now reads **"USD  US dollars"**.
- A new pale-yellow **warning callout** appears directly under the currency select: **"Document value currency must match your default currency to be displayed in the Dashboard/Reporting."** (i.e., USD ≠ workspace default SGD → reporting caveat).
- The summary row now reads **"Document value  $0.00"** (symbol formatting instead of code prefix), and the **top-bar meta** switches to "Draft • **$0.00**". Timestamp resets to "Updated less than a minute ago" (autosaved).
- SOURCE remains "Document total"; VARIABLE row unchanged (`Document.Value`).

## 3. Exhaustive UI inventory

### Document value panel
- Header: **"Document value"** + `×`.
- Description paragraph (verbatim above).
- **CURRENCY**: uppercase gray label; select control 40px with `CODE + name` composite value and caret.
- Conditional callout (frame 3 only): pale-yellow rounded box, dark text: "Document value currency must match your default currency to be displayed in the Dashboard/Reporting."
- **SOURCE**: two radios — "Custom amount" / "Document total" (green selected dot). Choosing Custom would presumably reveal an amount input (not shown).
- Pricing hint callout: pale-yellow box: "Add quote or pricing table in the document." + green inline link **"Go to content block builder"**.
- Summary row: light-gray rounded bar, "Document value" left, amount right in bold ("SGD 0.00" → "$0.00").
- **VARIABLE** section: row "Document.Value" + trailing insert/copy icon — exposes the value as a mergeable variable for use inside content.

### Currency dropdown
- Row height ~44px; code in dark 15px, name in gray 15px, 8px gap; current row shaded; popular-currencies group pinned above the alphabetical list; scrollable.

### Document canvas (page shown)
- Blue H2 "Document subtitle"; text field "Value 1"; Initials box; Signature box (pen icon); 2 checkboxes (one checked); radios Yes (selected)/No; dropdown "Please select..."; upload button "Click to upload a ..."; "Created by:" with tokens Jane / Doe / JDMobbin; "Prepared for:" with [Client.FirstName] [Client.LastName] / [Client.Company] highlighted tokens.
- **ATTACHMENT** section strip (uppercase gray label, center `+`) and attachment card: paperclip icon, "Dummy Data - Oceania Fisherman - Data.xlsx", "47 KB".
- Fields render in an olive/tan "assigned-field" color scheme (fill + border + label), distinct from content blocks.

### Chrome
- Top bar identical to sibling flows; the currency+amount text in the meta row is the entry point and reflects the panel state live ("SGD 0.00" → "$0.00").
- Content panel (frame 0) exactly as inventoried in Changing-document-theme frame 0.

## 4. Interaction & motion details

- Clicking the top-bar value ("SGD 0.00") opens the Document value panel — status text doubles as a control.
- Currency selection is instant: closes dropdown, reformats all value displays (panel summary + top bar), autosaves, and conditionally shows the default-currency/reporting warning when the chosen currency differs from the workspace default.
- Value SOURCE toggles between a manually entered amount and the auto-computed total of pricing tables/quotes in the document; with no pricing blocks present the total is 0.00 and the panel nudges the user to add one via the content block builder link.
- The `Document.Value` variable makes the computed value insertable/referenceable inside document content.

## 5. Visual design notes

- Panel typography mirrors the other settings panels: 18px semibold header, 14px body gray-700, 11px uppercase section labels.
- Currency display convention: `CODE name` pair in controls/rows; amounts formatted per currency (code-prefixed "SGD 0.00" vs symbol "$0.00").
- Callouts are soft yellow (#FDF7E2-ish) rounded rectangles used for both informational nudges and policy warnings; links inside are PandaDoc green.
- Fillable fields on canvas use a distinct olive/khaki palette (recipient-color coding) so they read as interactive slots vs. static content.

## 6. Data-model implications

- **Document value model**: `{ currency: ISO4217, source: 'custom' | 'document_total', amount, customAmount? }` — amount derived from pricing tables/quotes when `source = document_total`; currency is per-document.
- Workspace has a **default currency** setting; documents in other currencies still work but are excluded (or excluded from conversion) in Dashboard/Reporting — hence the warning copy.
- Currency list = pinned popular set + full ISO list with display names; searchability not shown but the pattern implies static reference data.
- The document value is exposed as a template variable **`Document.Value`** usable in content (merge-field system integrates with pricing).
- Changing currency does not convert amounts — it relabels/reformats (0.00 stayed 0.00) — so the model stores raw numeric + currency code separately.
- Autosave on change; top-bar chip is bound to the same store as the panel summary row.
