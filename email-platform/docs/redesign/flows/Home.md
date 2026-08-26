# Flow: Home (9 frames)

Source folder: `pandadoc-flows/Home/` — files `PandaDoc Web Home 0.png` … `PandaDoc Web Home 8.png`

## 1. Purpose

The Home dashboard is the landing surface after login. It gives the user (a) promotional/onboarding education cards, (b) a status-segmented list of their recent documents ("Drafts", "Actions required", "Waiting for others", "Declined", "Completed", "Suggested edits"), (c) an onboarding "Get started" checklist with trial/billing state, and (d) a reverse-chronological "Timeline" activity feed of document events. This flow also demonstrates the global navigation drawer, the recipients hover popover, and the Help menu.

## 2. Frame-by-frame narrative

### Frame 0 — Global nav drawer expanded over the document editor
- The user is inside the document editor (title truncated to "…Agreement" with a grey `DOCUMENTS` badge, "Updated 6 minutes ago") and has clicked/hovered the hamburger menu, expanding the **left navigation drawer** as a white overlay (~380px wide) on top of the editor. The editor behind stays visible: cover-page hero image, right-hand "Content" panel with block/field tiles, green "Send ▾" button in the top bar.
- Drawer contents top-to-bottom: PandaDoc "pd" logo square (dark green) + workspace name **JDMobbin** with a caret ▾; a divider; **+ Create new…** (green text, plus icon); nav items **Home**, **Inbox**, **Reports** (Reports has a small gold/yellow padlock icon at right = gated feature); section label **APPS**; **Documents** row (document icon, chevron ˄ = expanded) with an attached white sub-panel listing **My documents** (highlighted with light-grey active background), **Templates**, **Content library**, **Catalog**, **Forms**; then **Automations** (lightning icon, chevron ˅ collapsed), **Contacts** (people icon); section label **EXPLORE**; **Marketplace** (grid icon), **Template gallery** (page icon). Pinned to bottom: **Invite people** (person+ icon) and the user row **Jane Doe** with round "JD" avatar (salmon/orange tint) and a "…" overflow button.
- This frame establishes how the user navigates from the editor to Home (clicking Home).

### Frame 1 — Home dashboard, first load (trial banner, 5 drafts)
- Full Home screen. What changed: the drawer is collapsed back to the slim white sidebar (now permanently visible at ~335px, no overlay), and the main content is the Home dashboard.
- A pale-yellow **trial banner** spans the very top: "Your PandaDoc trial ends in **9 days**. Start your subscription today" (the second sentence is a green link) with an **X** close at far right.
- Header tabs under the banner: **Home** (bold, page title), then sub-tabs **Overview** (active, green underline) and **Team dashboard**. Top right: **Search** button (magnifier icon, light-grey rounded rect) and a **?** help icon button.
- Three promo cards in a row: green-tinted "**Save time with templates** — Send documents more efficiently by creating a master copy you can reuse."; peach-tinted "**Integrate with your favorite apps** — Explore dozens of CRMs, payment gateways, and other integrations."; lavender-tinted "**Show off your logo** — Stay on-brand by customizing emails with your organization's logo and colors." Each card has a black line-art illustration on the left.
- Below right of the cards: **3 months ▾** period dropdown (grey rounded button).
- **Status tab strip** (a horizontal carousel over the list): left chevron ‹, then tabs — **Drafts / 5 documents** (green pencil icon, active tab = white card raised above the strip), **Actions required / 0 documents** (grey exclamation-circle icon), **Waiting for others / 0 documents** (grey people icon), a partially-clipped next tab, right chevron ›, and a filter (sliders) icon at far right.
- Document table with column headers **Title | Status | Recipients | Status updated | Last action**. Rows grouped by date group headers **YESTERDAY** and **LAST WEEK** (small grey uppercase labels on full-width tinted band):
  - YESTERDAY: "**JDMobbin Contract** / by Jane Doe" — Status "◦ Draft" (grey dot) — recipients avatar stack "JS JS +1" — "Apr 22, 2024" — "commented by Tom Lee Apr 22, 2024".
  - YESTERDAY: "**Website Development Proposal & Agreement** / by Jane Doe" — Draft — "JS JD +1" — "Apr 22, 2024" — "created by Jane Doe Apr 22, 2024".
  - LAST WEEK: "**JDMobbin Proposal** / by Jane Doe" — Draft — "No recipients" — "Apr 19, 2024" — "created by Jane Doe Apr 19, 2024".
  - LAST WEEK: "**Green minimalist professional Business…** / by Jane Doe" — Draft — "No recipients" — "Apr 19, 2024" — "created by Jane Doe Apr 19, 2024".
  - LAST WEEK: "**Website Development Proposal & Agreement** / by Jane Doe" — Draft — "JD JS" — "Apr 17, 2024" — "created by Jane Doe Apr 17, 2024".
  - Each row has a grey page/file outline icon before the title. Titles are bold dark text; "by Jane Doe" is a smaller grey second line.
- **Right rail** (~360px): "**Get started**" card — "Learn more about PandaDoc in 6 simple steps"; checklist items with blue circular check badges and struck-through text for completed steps: ~~Sign-up to PandaDoc~~, ~~Create document from a template~~, ~~Create a template~~, ~~Invite team members~~; pending steps show a numbered badge instead: "**3** Send and sign a document / Try sending a sample d…" and "**5** Explore integrations / See how you can emb…" each with a right chevron ›. Below: "Your trial period is ending soon" + bold "**9 days left**", a thin progress bar (partially filled dark segment), and a full-width light-grey "**Pay now**" button.
- Below that: "**Timeline**" heading with a circular-refresh icon at right; first timeline card partially visible: "Agreement 1 **JDMobbin Cont…**" / "Jane Doe" / "◦ Draft   $0.00".
- Bottom-right: floating dark-green circular chat FAB (speech-bubble icon) with a small X dismiss above it.

### Frame 2 — Banner dismissed; data advanced (3 drafts; timeline shows completion)
- Change vs frame 1: the trial banner is gone (user clicked its X). The Drafts tab now reads **"Drafts / 3 documents"** and the YESTERDAY group is gone — the two yesterday documents have been completed elsewhere; only the three LAST WEEK drafts remain.
- The right-rail Timeline card now shows "Agreement 1 **JDMobbin Contract**" / "Jane Doe" / "**● Completed**" (green dot) and beneath it "**Jane Doe** manually completed · less than a minute ago".
- Everything else identical (promo cards, Get started checklist, Pay now).

### Frame 3 — Recipients hover popover ("TO SIGN")
- The cursor hovers the **recipient avatar stack ("JD JS")** on the "Website Development Proposal & Agreement" row (LAST WEEK). A white **popover** appears just right/below the avatars with a drop shadow:
  - Uppercase grey header "**TO SIGN**".
  - Row 1: JD avatar (salmon), "**Jane Doe** Signer" (the word "Signer" in red/brick color), sub-line "not viewed yet" (grey).
  - Row 2: JS avatar (olive/green), "**Jessica Smith** Signer", sub-line "not viewed yet".
- Nothing else changed. Timeline sub-text now reads "Jane Doe manually completed · 11 minutes ago" (time drifting between captures).

### Frame 4 — Help menu open
- The user clicked the **?** icon top-right. A white dropdown panel (~370px wide, shadowed, anchored under the icon) lists, each with a grey line icon: **Help Center** (?), **Learning Academy** (monitor), **Forums** (people), **Video tutorials** (play), **Live chat** (headset), **Submit a request** (paper plane), **My requests** (person). Divider. Text-only items: **System status**, **Product updates**, **Submit product idea**. Divider. **Cookie preferences** (cookie icon). Bottom row: black **App Store** badge ("Download on the App Store") and black **Google Play** badge ("GET IT ON Google Play").
- The menu overlaps the Get started card. Timeline text shows "· 6 minutes ago".

### Frame 5 — Status strip scrolled right (Declined / Completed / Suggested edits)
- The user clicked the strip's right chevron: the tab carousel now shows **Declined / 0 documents** (grey X-circle icon), **Completed / 2 documents** (grey checkbox icon), **Suggested edits / 0 documents** (grey page-pencil icon), plus ‹ chevron at the left edge and › + filter icons at right. No tab in view is selected (Drafts is scrolled out of view but still the active filter — the list below still shows the 3 LAST WEEK drafts).

### Frame 6 — Completed tab selected
- The user clicked **Completed**; the tab is now the raised white card with the icon and label rendered green. List content changed to group **TODAY** with 2 rows:
  - "**JDMobbin Contract** / by Jane Doe" — "**● Completed**" (green dot + green text) — "JS JS +1" — "Apr 23, 2024" — "manually completed by … Apr 23, 2024".
  - "**Website Development Proposal & Agreement** / by Jane Doe" — Completed — "JS JD +1" — "Apr 23, 2024" — "manually completed by … Apr 23, 2024".

### Frame 7 — Right rail scrolled; full Timeline cards
- The user scrolled the right rail. The Get started card is scrolled away (a sliver remains). **Timeline** heading with refresh icon at top. Timeline cards (each a white card, ~340px, rounded, subtle border):
  1. "Agreement 1 **JDMobbin Contract**" / "Jane Doe" / "● Completed    $0.00" — grey inset box "**Jane Doe** manually completed · less than a minute ago" — full-width **green banner** with white check icon: "This document was completed by all recipients less than a minute ago".
  2. "**Website Development Proposal …**" / "Jane Doe" / "● Completed    $0.00" — "**Jane Doe** manually completed · 1 minute ago" — green banner "This document was completed by all recipients 1 minute ago".
  3. "**JDMobbin Proposal**" / "Jane Doe" / "◦ Draft    $0.00" — "**Jane Doe** created · Apr 19, 2024".
  4. "**Green minimalist professional…**" / "Jane Doe" / "◦ Draft    SGD …" (amount clipped by the chat FAB) — "Jane Doe created · Apr 19, 2024".
- Main list still shows the Completed/TODAY view.

### Frame 8 — Timeline scrolled further
- Continued scroll of the right rail: cards now visible are (top clipped green banner), "**Website Development Proposal …** / Completed / $0.00" with its green banner, "**JDMobbin Proposal** / Draft / $0.00 / Jane Doe created · Apr 19, 2024", "**Green minimalist professional… ** / Draft / **SGD 0.00** / Jane Doe created · Apr 19, 2024", "**Website Development Proposal …** / Draft / $0.00 / Jane Doe created · Apr 17, 2024".
- Note the currency mixing: most docs "$0.00", the imported Green deck "SGD 0.00" — document currency is per-document.

## 3. Exhaustive UI inventory

### Global left sidebar (collapsed persistent state, frames 1–8)
- Width ~335px, white, right hairline border. Top: "pd" logo (rounded dark-green square, white monogram) + **JDMobbin** + caret ▾, and a **«** collapse chevron button at the row's right.
- **+ Create new…** — green text button with plus glyph, sits alone above the nav list; the highest-emphasis action in the sidebar.
- Nav list (icon + label, ~44px rows): **Home** (house icon; active state = white pill/card with bold label and left rounded highlight), **Inbox** (check-circle icon), **Reports** (bar-chart icon; in frame 0 it shows a gold padlock at right).
- **APPS** section label (tiny grey uppercase, letter-spaced). Items with disclosure chevrons: **Documents ˅**, **Automations ˅**, **Dev Center ˅** (window icon; present in frames 1–8 but *not* in the frame-0 drawer, which instead shows the EXPLORE items — the drawer and the pinned rail render slightly different item sets), **Contacts**.
- **EXPLORE** label; **Marketplace** (2×2 grid icon), **Template gallery** (page-in-frame icon).
- Bottom pinned: **Invite people** (person-plus), **Jane Doe** row (JD avatar + "…" overflow).

### Home header
- **Home** (H1-weight tab label), sub-tabs **Overview** (active: dark text + 3px green underline) and **Team dashboard** (grey). Right: **Search** button (grey rounded rect, magnifier + "Search") and **?** round outline icon.

### Promo cards (3-up row)
- Rounded ~8px cards, no border, flat tint fills (green `#eaf3e6`-ish, peach `#fdeee0`-ish, lavender `#eceafa`-ish). Layout: left black line-art illustration (~90px), right stacked bold title (~16px) + 3–4 line grey-black body (~13px). Not obviously clickable (no chevron/button).

### Period filter
- **3 months ▾** — grey pill button, right-aligned above the list.

### Status tab strip (list header carousel)
- A horizontal strip with 6 status tabs; visible 3 at a time plus chevrons ‹ › on both ends and a **filter (sliders)** icon button on the far right end.
- Full tab set observed: **Drafts** (pencil icon), **Actions required** (exclamation circle), **Waiting for others** (two-people), **Declined** (X in circle), **Completed** (checked box), **Suggested edits** (page + pencil). Each tab = icon + bold label + "N documents" count line.
- Active tab: rendered as a raised white card contiguous with the table below (no bottom border), label/icon colored (green for Drafts pencil / Completed check); inactive tabs sit on the grey strip.

### Document table
- Columns: **Title** (file icon + bold name + "by Jane Doe" grey subline), **Status** (dot + word: grey dot "Draft", green dot "Completed"), **Recipients** (overlapping circular avatar chips with 2-letter initials, colored fills — olive "JS", salmon "JD", green "+1"; or grey text "No recipients"), **Status updated** (date), **Last action** (two-line grey text, e.g. "commented by Tom Lee / Apr 22, 2024", "created by Jane Doe / Apr 19, 2024", "manually completed by … / Apr 23, 2024").
- Date group headers: **YESTERDAY**, **LAST WEEK**, **TODAY** — uppercase grey ~11px on a light band spanning the table width.
- Rows ~72px tall, hairline separators; hovering the recipients chip stack raises the "TO SIGN" popover (frame 3).

### "TO SIGN" popover (frame 3)
- White, rounded ~8px, medium shadow, ~300px wide. Header "TO SIGN" grey uppercase 11px. Rows: avatar (28px) + "**Name** Signer" (name bold dark; role word "Signer" in brick red) + grey subline "not viewed yet".

### Right rail — Get started card
- White card, rounded, hairline border. Title "**Get started**" (~18px bold), subtitle "Learn more about PandaDoc in 6 simple steps".
- Steps: completed = solid blue circle with white ✓ + struck-through grey label (~~Sign-up to PandaDoc~~, ~~Create document from a template~~, ~~Create a template~~, ~~Invite team members~~); incomplete = grey number badge ("3", "5") + bold label + one-line truncated helper + chevron › (rows: "Send and sign a document / Try sending a sample d…", "Explore integrations / See how you can emb…"). Rows separated by hairlines.
- Trial block: "Your trial period is ending soon" (grey) + right-aligned bold "9 days left"; slim progress bar (dark fill ~15%); **Pay now** — full-width light-grey rounded button, dark text.

### Right rail — Timeline
- Header "**Timeline**" bold + refresh (circular arrow) icon button right-aligned.
- Cards: line 1 = document name bold (may be prefixed "Agreement 1 " for grouped agreements), line 2 = owner "Jane Doe" grey, line 3 = status ("◦ Draft" grey / "● Completed" green) left + value right ("$0.00", "SGD 0.00").
- Event rows inside the card: grey inset rectangle "**Actor** action · relative/absolute time" (e.g., "Jane Doe manually completed · 1 minute ago", "Jane Doe created · Apr 19, 2024").
- Completion highlight: full-width **dark-green banner** (white ✓ icon left) "This document was completed by all recipients less than a minute ago" / "…1 minute ago" — rounded bottom corners matching card.

### Help menu (frame 4)
- Items in order: Help Center, Learning Academy, Forums, Video tutorials, Live chat, Submit a request, My requests | System status, Product updates, Submit product idea | Cookie preferences | App Store + Google Play store badges. First group have grey outline icons; middle group are plain text; store badges are standard black badges.

### Trial banner (frame 1)
- Full-width pale yellow (#fdf8e9-ish) bar, centered text: "Your PandaDoc trial ends in **9 days**. " + green link "Start your subscription today", X at right. Thin darker hairline below.

### Misc
- Floating chat FAB: dark-green circle, white chat glyph, with small × above (dismissable). Present bottom-right on every Home frame.
- Footer band (all frames): dark charcoal strip "pd PandaDoc" left and "curated by Mobbin" right — this is Mobbin gallery chrome, **not** part of the product; exclude from rebuild.

## 4. Interaction & motion details
- Sidebar expands as an overlay drawer (frame 0) on hamburger interaction inside the editor; on Home it is a static pinned rail with a « collapse toggle.
- "Documents" nav item is an accordion: expanded shows a nested flyout/sub-list (My documents, Templates, Content library, Catalog, Forms) with the current page highlighted.
- Status tabs are a scrollable carousel (chevrons page the tab set); selecting a tab swaps the table contents and re-groups by date; active tab visually merges with the table (raised card).
- Recipient avatar stacks reveal a hover popover listing each recipient with role + viewed state; popover appears adjacent to the stack, no click needed.
- Help "?" opens an anchored dropdown; trial banner is dismissible; right rail scrolls independently of the document list; Timeline has a manual refresh icon.
- Timeline event rows animate in as new events happen (times shown as live relative timestamps: "less than a minute ago", "1 minute ago").

## 5. Visual design notes
- Palette: near-white app background `#fafaf8`; white cards; primary/brand green ≈ `#2c7a4b`–`#1f7a52` (Send button, active tab underline, links, completed banner); status green for Completed dots/text; brick red for "Signer" role; blue `#2f6fed` for checklist check badges; muted gold for the lock icon; salmon/olive pastel avatar fills.
- Typography: geometric-humanist sans (PandaDoc's Graphik-like). H1 ~22–24px bold; card titles 16px semibold; body/table 14px; metadata/sublines 12–13px grey `#767672`; section labels 11px uppercase letter-spaced.
- Spacing: 24–32px page gutters; cards radius 8px; buttons radius 6–8px; table rows 64–72px; generous 16px internal card padding.
- Shadows: overlays (popover, help menu, drawer) get soft medium shadows; in-page cards rely on hairline borders `#e6e5e1` instead.
- Iconography: 1.5px-stroke outline icons, 20–24px, monochrome grey; colored only when active (green).

## 6. Data-model implications
- **Document** entity: id, title, owner ("by Jane Doe"), status enum observed {Draft, Actions required, Waiting for others, Declined, Completed, Suggested edits — the six list filters; dot colors grey/green}, statusUpdatedAt, lastAction {verb: created | commented | manually completed | marked resolved, actor, timestamp}, currency + monetary value per document ("$0.00", "SGD 0.00"), pages, folder.
- **Recipient**: person (name, initials, avatar color), role ("Signer"), viewedState ("not viewed yet"), ordered stack; documents may have 0..n ("No recipients").
- **Activity/Timeline event**: actor, verb (created / manually completed / completed-by-all), target document, timestamp; completion produces a special "completed by all recipients" system event.
- **Onboarding checklist**: 6 predefined steps with completed flags, per-workspace.
- **Subscription/trial**: trial end date drives banner + "N days left" + Pay now.
- Grouping logic: date bucketing into TODAY / YESTERDAY / LAST WEEK; period filter (3 months) bounds the list.
- Workspaces: top-left "JDMobbin ▾" implies multi-workspace switcher; Reports behind a paid-plan lock.
