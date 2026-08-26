# Flow: Adding a payment extension (4 frames)

Source folder: `pandadoc-flows/Adding-a-payment-extension/` — frames `PandaDoc Web Adding a payment extension 0.png` … `3.png`.

## 1. Purpose

The user installs the **Payment** extension onto the document from the **Extensions** panel (the add-apps icon at the bottom of the right icon rail). Once added, a new **$** icon appears in the icon rail and the **Payment** panel opens, offering payment-gateway connections (Stripe, Authorize.net, Square, QuickBooks Payments, PayPal), a fee note, help links, and a "Remove payment app" action. A toast confirms: "You have successfully added Payment app." The premise (stated in the extension card copy): customers receive a payment request when they sign the document.

## 2. Frame-by-frame narrative

### Frame 0 — Starting state: page 1, Content panel open
- Standard editor state on page 1 of "JDMobbin Contract" (2 pages, "Draft • SGD 0.00", "Updated less than a minute ago"): black logo tile, black H1 "JDMobbin Web Design Agreement", YouTube block. Right panel = **Content** (BLOCKS grid + FILLABLE FIELDS FOR + field tiles).
- Icon rail (top→bottom): `+` (blue, active), people, variables, fields-frame, palette, form/approvals, link, **apps-grid icon (Extensions)** — the last one is the flow's entry point. No `$` icon yet.

### Frame 1 — Scrolled to page 2 (fields page), still Content panel
- The user scrolled to the later page showing fillable fields: blue H2 **"Document subtitle"**, text field **"Value 1"**, **Initials** box, **Signature** box, two checkboxes (first checked), radios **Yes** (selected)/**No**, dropdown **"Please select..."**, upload button **"Click to upload a ..."**, **"Created by:"** tokens (Jane / Doe / JDMobbin), **"Prepared for:"** tokens ([Client.FirstName] [Client.LastName] / [Client.Company]).
- Below the page: **ATTACHMENT** strip with `+` and the attachment card **"Dummy Data - Oceania Fisherman - Data.xlsx" / "47 KB"**, then a trailing `+`.
- Meta: "Updated 32 minutes ago". Panel and rail unchanged (Extensions not yet opened). This frame just repositions the canvas before the extension work.

### Frame 2 — Extensions panel ("READY TO ACTIVATE" catalog)
- **User action:** clicked the **apps-grid icon** (bottom of the rail; now shown active/colored with a small "+" motif and an indicator bar).
- The right panel becomes **"Extensions"** (header + `×`) with section label **"READY TO ACTIVATE"** and a vertical list of extension cards (white, bordered, icon top-left, bold name, gray description):
  1. **Payment** — green circled **$** icon — "Your customers will receive a payment request when they sign your document."
  2. **HubSpot** — orange HubSpot sprocket logo — "Link your document to a Deal and import data from HubSpot."
  3. **Pipedrive** — green Pipedrive "P" logo — "Link your document to a Deal and import data from Pipedrive."
  4. **Profit margin** — green **%** icon — "Automatically calculate your total profit margin from a pricing table."
  5. **Netsuite** — NetSuite logo — "Link your document to a Vendor, Purchase Order and import data from NetSuite"
  6. **Greenhouse** — Greenhouse logo — "Link your document to a Candidate, Application, Job, Offer and import data from Greenhouse" (card partially cut by the viewport; more cards continue below).
- Meta: "Updated 1 minute ago". Canvas unchanged.

### Frame 3 — Payment extension added; Payment panel + success toast
- **User action:** clicked the **Payment** card (activating the extension).
- The right panel now shows **"Payment"** (header + `×`) with subtitle copy: **"Your customers will receive a payment request when they sign your document."**
- Section **"CONNECT PAYMENT GATEWAY"** — a list of gateway rows (white cards, brand logo left, name in semibold):
  1. **Stripe** (purple "S" square)
  2. **Authorize.net** (blue "A" square)
  3. **Square** (black square logo)
  4. **QuickBooks Payments** (green circular "qb" logo)
  5. **PayPal** (PayPal "P" logo)
- Below the list: **"$0.00 PandaDoc Fee ⓘ"** (bold amount + gray label + info icon).
- Section **"HELP TOPICS"** — three green external links, each with an external-link glyph: **"Set up Payment"**, **"Recurring charges"**, **"Customer perspective"**.
- Bottom: full-width light-gray button **"Remove payment app"**.
- The icon rail now contains a **green $ circle icon** (the Payment extension's rail entry) in an active state with the panel's top edge accented green; the apps-grid icon returns to normal.
- A dark **toast** overlays the bottom of the canvas: green check-in-circle + **"You have successfully added Payment app."** + `×` dismiss.
- Meta returns to "Updated less than a minute ago" (the activation persisted).

## 3. Exhaustive UI inventory

### Extensions panel (frame 2)
- Header: **"Extensions"** + `×`.
- Section label: **"READY TO ACTIVATE"** (uppercase, gray, letterspaced).
- Extension cards (full-width, ~110px tall, 1px border, 8px radius, 16px padding): brand icon (~28px) top-left, bold 16px name to its right, 14px gray multi-line description below. Exact copy transcribed in the narrative above (Payment, HubSpot, Pipedrive, Profit margin, Netsuite, Greenhouse…).
- Cards are clickable in their entirety (no explicit "Activate" button visible).

### Payment panel (frame 3)
- Header: **"Payment"** + `×`; description line: "Your customers will receive a payment request when they sign your document."
- **CONNECT PAYMENT GATEWAY** label.
- Gateway rows (~64px, full width, border, radius, logo 32px + name): **Stripe / Authorize.net / Square / QuickBooks Payments / PayPal** (clicking one presumably starts that gateway's OAuth/connect flow — not shown).
- Fee line: **"$0.00 PandaDoc Fee"** + ⓘ tooltip icon.
- **HELP TOPICS**: links **Set up Payment ↗ / Recurring charges ↗ / Customer perspective ↗** (green, external-link icons).
- **"Remove payment app"** — neutral gray full-width button (uninstall affordance).

### Icon rail states
- Before: `+`, people, variables, fields, palette, form, link, apps-grid.
- After activation: a green **$-in-circle** icon is inserted into the rail (above link icon in later frames of other flows) and is the active item while the Payment panel is open. Extensions therefore dynamically extend the rail with their own panel icons.

### Canvas (frames 1–3, fields page)
- As inventoried in Changing-currency frame 0 (same page): Document subtitle (blue), Value 1 text field, Initials, Signature, checkboxes, Yes/No radios, "Please select..." dropdown, "Click to upload a ..." button, Created by / Prepared for token rows, ATTACHMENT strip + "Dummy Data - Oceania Fisherman - Data.xlsx / 47 KB" card.

### Toast
- Dark charcoal bar, bottom-center: green circled check + **"You have successfully added Payment app."** + `×` (icon-only dismiss, unlike the "Dismiss" text button used in theme toasts).

## 4. Interaction & motion details

- Extensions are document-level add-ons activated from a catalog panel; activation is one click, immediate, and confirmed by toast + a new rail icon + auto-opening the extension's own panel.
- The Payment extension's panel is a configuration surface: choose/connect a gateway (5 providers), review fees, follow help links, or uninstall via "Remove payment app".
- Payment semantics: the request is triggered on signature completion (per the copy) — the extension binds collection to the signing flow rather than embedding a pay button in content.
- The `$` rail icon persists across sessions (it appears in the Saving-a-theme/Deleting-a-theme/Layout flows captured afterwards), confirming activation is persisted state, not a transient panel.
- "Profit margin" extension copy reveals extensions can also be computed-analytics add-ons over pricing tables, not only integrations.

## 5. Visual design notes

- Catalog cards and gateway rows share the same card language as theme cards: white, 1px #E0E0E0 border, ~8px radius, generous padding.
- Brand logos are full-color; the product's own extensions (Payment, Profit margin) use green glyph-in-circle icons to match PandaDoc's palette.
- The active extension panel gets a green accent line at the very top edge of the sidebar (visible above "Payment").
- Section labels stay uppercase gray; help links are green with trailing external-link glyphs; destructive/uninstall is a neutral gray button (not red) since removal is low-risk.

## 6. Data-model implications

- **Extension model**: workspace/document-scoped `{ id, name, icon, description, status: 'ready_to_activate' | 'active', railIcon?, panel? }`; activating creates a document-extension association, injects a rail entry, and mounts a dedicated settings panel.
- **Payment extension model**: `{ gateway: 'stripe' | 'authorize_net' | 'square' | 'quickbooks' | 'paypal' | null, fee: { amount, currency }, active: bool }` — gateway connection is a separate OAuth-style step after activation; until then the panel shows the connect list.
- Payment is linked to the signing lifecycle: on completion of signing, a payment request for the document total (see Document value/pricing model) is issued to the customer — implying the payment amount derives from the document's pricing/value model and currency.
- Integration extensions (HubSpot/Pipedrive/Netsuite/Greenhouse) follow a "link document to external object + import data" pattern — a document↔CRM-record association plus variable/data import.
- Uninstall ("Remove payment app") removes the association and the rail icon; catalog card returns to READY TO ACTIVATE.
