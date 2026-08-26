# Flow: Send a document (6 frames)

> Source: `pandadoc-flows/Send-a-document/PandaDoc Web Send a document 0..5.png`
> Note: every frame carries a dark capture footer band ("PandaDoc … curated by Mobbin") that is NOT product UI. Ignore it when rebuilding.

## 1. Purpose

Preparing a draft document so it can be sent for signature: choosing the delivery channel from the **Send** split button (Email/SMS, Link, or Sign in person), resolving unassigned fillable fields by assigning them to recipients, and satisfying send-time preconditions (here: assigning a payer and connecting a payment gateway because the document contains a payment/Card-details element). The flow shows that "Send" is not a single form — it is a gate that validates recipients, field assignment, and payment configuration before dispatch.

## 2. Frame-by-frame narrative

### Frame 0 — Baseline editor (draft, no recipients yet)
The document editor for "JDMobbin Contract". Status line reads `Draft • SGD 0.00 • All documents • Updated less than a minute ago`. The page canvas shows a 2-page document ("2 pages") whose first page contains: a black square logo block (white geometric "M"), the heading "JDMobbin Web Design Agreement", and an embedded YouTube video player ("Going down on a curved hill", with Watch Later / Share overlays and a red play button, "Watch on YouTube" badge bottom-left). The right Content panel is open; the "FILLABLE FIELDS FOR" selector shows the empty-state search input "Start typing name or email" — i.e., no recipient is selected yet. Top-right actions: `+ Invite` (outlined), green `Send ▾`, then icon buttons (eye, comment bubble, info "i", kebab ⋮), `? Need help`, and the user avatar "JD".

### Frame 1 — Send menu opened
What changed: the document now has recipients — the top bar shows an avatar strip `TL / JD JS JS` plus a `Manage` button (people icon), the breadcrumb reads `Agreement 1  JDMobbin Contract`, value shows `$0.00`, timestamp "Updated about 16 hours ago", and the doc is now "3 pages" with a yellow-highlighted inline token `[Client Address]` under the heading. The user clicked the green **Send ▾** button, opening a dropdown anchored under it:
- Header (grey, non-interactive): **Send document via**
- ✉ **Email / Text (SMS)**
- 🔗 **Link**
- (separator)
- 👥 **Sign in person**
The Content panel's "FILLABLE FIELDS FOR" now shows `● Jane Doe (you)` (orange dot). The `$` payment icon in the right icon rail is now green (a payment element exists in the doc).

### Frame 2 — Field assignment pass ("You have 1 unassigned field")
User scrolled to an inner page ("Document Title" / "Document subtitle" placeholders). The second toolbar row now shows a **field-completion progress bar** (dark-green fill ~85%) with **up/down chevron buttons** to jump between fields, a black tooltip below the bar reading **"You have 1 unassigned field"**, and an **`Assign all`** text button before the `Editing ▾` mode selector. A selected field shows its floating black toolbar: `15 | 👤+ Assign | [duplicate icon] [link icon] [sliders icon] [trash icon]`. Clicking **Assign** opened a white popover listing recipients:
- `JD` **Jane Doe (you)** `CC` — jdoe2@content-mobbin.com
- `JS` **Jon Smith** `CC` — jonsmith@content-mobbin.com
- `JS` **Jessica Smith** `Signer` (red label) — jsmith.mobbin5@gmail.com
- 👤+ **Add recipient** (green)
- 👥+ **Add recipient group** (green)
Visible page fields: radio group **Yes** (selected, green) / **No**; dropdown `Please select... ▾`; upload button `⬆ Click to upload a file`; two checkboxes (first checked, second empty); footer tokens `Created by:` `Jane` `Doe` `JDMobbin` and `Prepared for:` `[Client.FirstName] [Client.LastName] [Client.Company]` (yellow-highlighted variable tokens).

### Frame 3 — "Assign a payer" modal
User assigned the field to Jessica (field toolbar now reads `15 | ● Jessica S. | …`) and attempted to proceed to send. Because the document contains a payment element with no payer, a centered modal appears over a dimmed canvas:
- Title: **Assign a payer** (with X close)
- Body: *"Please assign a payer to send this document using payment."*
- Buttons: `Cancel` (grey, left) / **`Configure`** (solid green, right)
Behind the modal the canvas also shows a text field containing "Value 1", an **Initials** box, and a **Signature** box (tan/olive outlined signer fields).

### Frame 4 — Payment panel (gateway list)
"Configure" opened the right-side **Payment** panel (replacing Content):
- Header: **Payment** + X
- Sub-copy: *"Your customers will receive a payment request when they sign your document."*
- Section label: **CONNECT PAYMENT GATEWAY**
- Vertical list of white gateway cards, each logo + name: **Stripe**, **Authorize.net**, **Square**, **QuickBooks Payments**, **PayPal**
- Fee line: **$0.00 PandaDoc Fee ⓘ**
- Section: **HELP TOPICS** with three green external links: `Set up Payment ↗`, `Recurring charges ↗`, `Customer perspective ↗`
- Full-width grey button: **`Remove payment app`**
The `$` icon in the icon rail is highlighted with a green active indicator.

### Frame 5 — Gateway hover → Connect
Identical panel, except the **PayPal** row is hovered: its label is replaced by a blue **`Connect`** action with an external-link (↗) icon — the affordance for launching the gateway OAuth/connect flow. Everything else unchanged.

## 3. Exhaustive UI inventory

### Top bar (row 1, white, full width)
| Control | Exact label / icon | Position | State |
|---|---|---|---|
| Hamburger | ☰ (3 lines) | far left | default |
| Breadcrumb | `Agreement 1` (grey) `JDMobbin Contract` (bold black) | left | static text |
| Type pill | `DOCUMENTS` (grey uppercase pill) | right of title | static |
| Status row | `● Draft • SGD 0.00 (or $0.00) • 📁 All documents • Updated …` | under title | grey small text; status dot grey |
| Recipient avatars | `TL` (or `T5`) `/` `JD` `JS` `JS` circle chips | center-right | orange/green/blue tinted initials; `/` separates sender from recipients |
| Manage | 👥 `Manage` | after avatars | grey outlined |
| Invite | 👤+ `Invite` | next | white button, thin border |
| Send | `Send ▾` | next | solid dark-green split button, white text |
| Icons | eye, 💬, ⓘ, ⋮ | next | grey icon buttons |
| Help | `? Need help` | right | grey pill with ? in circle |
| Account avatar | `JD` | far right | orange circle |

### Toolbar (row 2)
`[pages icon] 1` counter · `+ Document` · undo ↶ / redo ↷ · (frame 2 only) green progress bar + ▲▼ field-step buttons + `Assign all` · `✏ Editing ▾` (pale-green pill, right end).

### Canvas
Light-grey background; centered white page card with drop shadow. Above the page: document name ("JDMobbin Contract"), "2 pages"/"3 pages", a centered `+` (insert page/content between pages) and `…` at the right edge.

### Right icon rail (top→bottom)
Blue `+` (Content), 👥 (recipients), variables icon, `[T]` fields icon, 🎨 (theme), workflow icon, `$` (payment; green when payment app present), 🔗 (link), grid/apps icon.

### Content panel (default right panel)
- Header `Content` + X.
- `BLOCKS` (grey uppercase) — 2-column tile grid, each tile = label left + line-art icon right: `Text`, `Image`, `Video`, `Table`, `Pricing table`, `Quote builder`, `Table of contents`, `Page break`.
- `FILLABLE FIELDS FOR` + assignee dropdown (`🔍 Start typing name or email ▾` empty state → `● Jane Doe (you) ▾` once selected; colored dot matches recipient color).
- Field tiles (2-col, tan/orange icons): `Text field`, `Signature`, `Initials`, `Date`, `Checkbox`, `Radio buttons`, `Dropdown`, `Card details`, `Collect files`, `Stamp`.

### Send dropdown (frame 1)
White card, right-aligned under Send; rows 44px: header **Send document via**; `✉ Email / Text (SMS)`; `🔗 Link`; divider; `👥 Sign in person`.

### Field toolbar + assign popover (frame 2)
Black rounded toolbar: page/field number `15`, `👤+ Assign` (white text), then white icons: add-to-page, link, sliders (properties), trash. Popover below-left: white card, rows with 32px avatar + bold name + grey role suffix (`CC` grey / `Signer` red) + grey email; footer actions in green with icons: `Add recipient`, `Add recipient group`.

### Assign-a-payer modal (frame 3)
~640px centered white modal, 8px radius; title 20px bold left, X right; single body line; footer `Cancel` (grey ghost) left, `Configure` (green solid) right.

### Payment panel (frames 4–5)
Widths ~350px. Gateway cards: white, 1px grey border, 8px radius, 64px tall, brand logo left (Stripe "S" purple, Authorize.net "A" navy, Square black square, QuickBooks green circle "qb", PayPal blue "P"), bold name; hover swaps name for blue `Connect ↗`. Fee row: bold `$0.00` + grey "PandaDoc Fee" + ⓘ. Help links green with ↗ boxes. `Remove payment app` full-width light-grey button, dark text.

## 4. Interaction & motion details
- **Send is a split-button menu**, not an immediate action: channel choice first (Email/SMS, Link, Sign in person).
- **Field-assignment gate**: progress bar + tooltip counts unassigned fields; ▲▼ steps through fields; `Assign all` bulk-assigns; per-field assign popover lists existing recipients with roles and allows adding recipients inline.
- **Payer gate**: modal interrupts the send if a payment element lacks a payer; `Configure` deep-links to the Payment panel rather than fixing inline.
- Panels swap in the same right sidebar (Content ↔ Payment); modals dim the canvas; popovers do not.
- Gateways use hover-reveal `Connect` (external OAuth), and a destructive-lite `Remove payment app` at panel bottom.

## 5. Visual design notes
- Green (#2E7D5B-ish) is the single primary action color (Send, Configure, Apply, links); recipient identity uses per-person hue-coded avatar chips reused everywhere (top bar, popovers, field toolbar, tokens).
- Fillable signer fields render as tan/olive outlined boxes tinted per assignee; variable tokens render as yellow-highlight inline chips (`[Client Address]`, `[Client.FirstName]`).
- The black floating field toolbar mirrors Google-Docs-style contextual chrome.
- Progress bar is thin (4px), dark green on grey track, sitting in the toolbar row center.

## 6. Data-model implications
- Document: `status` (Draft shown; dot indicator), `currency` + `value` (SGD 0.00 / $0.00 — pricing-table dependent), `folder` (All documents), `updatedAt`, `pages`.
- Recipients: ordered list with `role ∈ {Signer, CC}` (and sender), each with color assignment; groups supported ("Add recipient group").
- Fields: numbered instances (e.g., `15`), each `assignee` (recipient or unassigned), type (text/signature/initials/date/checkbox/radio/dropdown/upload/card details/stamp); document-level derived counter of unassigned fields powers the progress bar and send gating.
- Payment: at most one "payment app" per doc (gateway connection: stripe/authorize/square/quickbooks/paypal), a `payer` (must be a recipient) required before send, and a platform fee display.
- Send channels are alternative dispatch modes of the same document: email/SMS notification, shareable link, or in-person signing session.
