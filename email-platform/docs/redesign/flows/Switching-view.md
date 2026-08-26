# Flow: Switching view (3 frames)

Source folder: `pandadoc-flows/Switching-view/` — files `PandaDoc Web Switching view 0.png` … `2.png`

## 1. Purpose

Inside the "Create a document" wizard's template picker, the user (a) expands the **Template Gallery "More"** category list in the left rail and (b) toggles the template collection from **grid view** to **list view** using the view-toggle control. Demonstrates the dual presentation of the same template collection and the category taxonomy.

## 2. Frame-by-frame narrative

### Frame 0 — Grid view, categories collapsed
- Standard "Create a document" modal (see *Creating-a-document* frame 2 inventory). Left-rail "Template Gallery ✦" shows only: **Featured**, **Community Gallery**, **Presentations**, and a collapsed "**More ˅**" toggle.
- Main area: search input, dashed dropzone, section header "Create a document from a template, or start with a blank document" with the **view toggle** at the right — list icon (≡) grey/inactive, grid icon (⊞) active on a grey pill.
- Template grid (2 rows × 6): Blank document (+), New Template, Website Development Proposal &…, Sample Sales Quote, Sample Invoice, Start exploring here! (Product guide); Sample Sales Proposal, Conversion Rate Optimization Propos…, HVAC Proposal Template, Business Proposal Template UK, Advertising Sales Proposal Template, Mortgage Proposal Template.

### Frame 1 — "More" expanded (grid view retained)
- User clicked "**More ˅**". The Template Gallery list in the rail now shows an expanded category taxonomy (More toggle disappears/rolls into the list): **Featured**, **Community Gallery**, **Presentations**, **Agreements**, **Brief Templates**, **Business plans**, **Car**, **Construction**, **Consulting**, **Contracts** (list continues below the fold — clipped at the modal bottom edge).
- Main pane unchanged (grid view, same 12 cards).

### Frame 2 — List view
- User clicked the **list icon (≡)** in the view toggle. The toggle now shows list active (dark on pill) and grid inactive.
- The template collection re-renders as **full-width rows**, one per template, each a white hairline-bordered row (~64px) with a small square thumbnail (~44px) at left and the template name in bold 15px:
  1. **Blank document** (row shows a "+" glyph instead of a thumbnail)
  2. **New Template** (blank white thumb)
  3. **Website Development Proposal & Agreement** (dark cover thumb) — note: full name now visible, untruncated (list view shows longer titles than grid captions)
  4. **Sample Sales Quote**
  5. **Sample Invoice**
  6. **Start exploring here! (Product guide)**
  7. **Sample Sales Proposal**
  8. **Conversion Rate Optimization Proposal Template** (full name untruncated)
- The left-rail categories remain expanded (Featured … Contracts), confirming rail state and view state are independent.

## 3. Exhaustive UI inventory

### View toggle
- Two 28px icon buttons side by side, right-aligned on the section-header row: list (three horizontal lines) and grid (2×2 squares). Active = darker icon on a light-grey rounded pill; inactive = plain grey icon. Toggle is sticky within the session (frame 2 keeps list view).

### Template Gallery category list (expanded)
- Exact labels observed, in order: Featured, Community Gallery, Presentations, Agreements, Brief Templates, Business plans, Car, Construction, Consulting, Contracts, … (alphabetical after the three curated entries; list clipped). Plain dark-grey text links, ~15px, ~36px row height, no icons.

### List view rows
- Row anatomy: 12px padding, thumbnail (hairline border, 4px radius), 16px gap, bold name, whole row clickable; rows separated by 8px gaps rather than a continuous table (each row is an individual bordered card).
- Grid view cards: portrait 3:4 thumbnails ~185px wide with caption below (bold 14px, centered, truncating with "…").

### Constant chrome
- Stepper (Get started active), ✕ close, search "Search templates", dashed dropzone with "Select files", section title "Create a document from a template, or start with a blank document" — identical across all three frames.

## 4. Interaction & motion details
- "More ˅" is a disclosure that extends the rail list in place (no navigation).
- View toggle switches the same collection between card grid and stacked list instantly; selection targets and order are identical in both.
- List view favors scanability/long titles; grid favors visual previews — both remain fully clickable creation entry points.
- Category links would filter the collection by vertical (Agreements, Car, Construction, …) — the taxonomy doubles as the Template Gallery navigation.

## 5. Visual design notes
- List rows are separate white cards on the pane background, radius 6px, hairline `#e6e5e1` borders — consistent with tile styling elsewhere.
- The active toggle pill matches the active-rail-row treatment (light grey rounded fill) — a single "selected" visual token reused across the system.
- Thumbnails in list view are miniature versions of the grid art, preserving recognition between views.

## 6. Data-model implications
- **Template** entity: name, thumbnail, source/type (blank pseudo-entry, user template, sample, gallery template), category tags (Agreements, Business plans, Car, Construction, Consulting, Contracts, Presentations, Brief Templates, plus curated collections Featured / Community Gallery).
- View preference (grid|list) is UI state, likely persisted per user.
- The picker collection mixes system pseudo-items ("Blank document", "New Template") with real templates — rebuilders should model these as list items with distinct behaviors, rendered uniformly.
