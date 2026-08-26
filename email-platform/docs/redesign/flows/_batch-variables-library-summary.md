# Batch summary: Variables, Rules (conditional logic), and Content Library

Covers flows: Adding-a-custom-variable, Copying-a-custom-variable, Adding-a-variable-value, Adding-a-rule, Adding-items-from-content-library, Adding-document-to-content-library, Searching-content-library-highlights.

---

## 1. The variables system, end to end

### Concept
A variable is a named, document-scoped value referenced in text with bracket syntax: `[YourVariable.Name]`. The panel's own definition (verbatim): "Using a variable helps save time. Simply add it once, then let it populate throughout your document or template automatically. A variable is enclosed within brackets such as [YourVariable.Name] — you can choose from our list or create your own."

### Registry (Variables side panel)
- Opened from the right icon rail (bracket icon). Structure top→bottom: educational intro (3 paragraphs + looping animation + "Learn more ↗" + "Hide"), primary button **"+ Add custom variable"**, search box, count line ("12 VARIABLES SHOWN") with sort control, then grouped lists.
- Groups are computed:
  - **CUSTOM** — "These variables are created and named by users." (e.g. Client.Company, Client.FirstName, Sender.FirstName…)
  - **NOT USED** — "These variables haven't been added to the document." (usageCount = 0; includes freshly created customs and untouched system vars)
- Row anatomy: token name (yellow-highlighted chip when used in the doc; plain text when not) + usage-count badge ("1") + hover-revealed **Copy** action (→ ✓ on click) + "⋯" overflow; directly beneath, an inline **value input** ("None" placeholder when empty).
- System variables pre-provisioned per document: `Document.CreatedDate` (auto "2024-04-22"), `Document.ExpirationDate`, `Document.RefNumber`, `Document.SentDate`, `Document.SeqNumber`, `Document.Value` ("$ 0.00"), plus `Sender.*` auto-filled from the account (Jane / Doe / JDMobbin) and `Client.*` empty until provided.

### Lifecycle
1. **Create**: "+ Add custom variable" → modal "Add new variable" with one input ("Variable Name"; CTA disabled until non-empty). Names are free text with spaces ("Client Address"); no brackets typed by the user.
2. **Confirm**: modal closes; toast "**<Name>** has been added." with a **Copy variable** button; the panel scrolls to and flash-highlights the new row (in NOT USED, value "None").
3. **Insert**: copy the token (panel hover Copy or the toast button) and paste into any text block; the editor recognizes `[Name]` in text and renders it as a yellow chip. (Text blocks are added by dragging the "Text" card from the Content panel.)
4. **Value**: set either in the panel's inline input or by clicking the token in the canvas, which opens a popover: bold variable name + trash icon, "VALUE" label, "Enter variable value" input. Committing re-renders **every occurrence** document-wide.
5. **Rendering rule**: unresolved = bracketed name on solid yellow highlight; resolved = the value in a thin yellow-outlined box (no brackets). Both survive as live inline nodes, not plain text.

### Distinction from fillable fields
Variables merge data **into** text (document-scoped, sender-controlled). Fillable fields (Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp) collect data **from** recipients: each is assigned to a recipient ("FILLABLE FIELDS FOR ● Jane Doe (you)"), drawn with a border in that recipient's identity color (orange/green), and has its own settings panel.

---

## 2. The rules / conditional-logic engine

### Anatomy (When / If / Then)
Launched from a field's settings ("CONDITIONAL LOGIC [NEW] → + Add a rule") or the ⚡ icon on the field toolbar. It opens a **full-screen rule mode**: top bar "Create a conditional rule — Set up a rule based on fillable fields." with Discard / **Save rule** (blue) / trash / help; the document stays visible as the picking surface.

- **When** (green tile): fixed trigger bound to the launching field — chip "<FieldID>" + "value is selected".
- **If** (orange tile): operator line "Value is equal to" + a searchable combobox "Create or select value" listing the field's option values ("Yes", "No") and offering creation of arbitrary values ("Add yes" row in green).
- **Then** (blue tile): action "Show these fields" → **Select fields** switches the canvas into picking mode: every eligible field gets a blue "+" badge (guidance toast: "Select any fields with a plus-sign icon."); clicked fields join the list (e.g. "☑ Checkbox2"); second toast: "Once you've finished adding fields, select **Save rule** or **Add another condition**."; **Done** ends picking.
- **"+ Add another condition"** adds more If/Then cards to the same rule.
- Save → toast "✓ Conditional rule has been saved."; the field toolbar's ⚡ becomes "⚡ Edit rule"; the settings panel shows a summary card "◉ <FieldID>" with pencil/trash and "1 condition is now active".

### Implied model
```
Rule {
  triggerFieldId,                 // owner field, e.g. RadioButtons1
  conditions: [{
    operator: "equals",           // fixed in this UI
    value: string,                // option value or free text
    actions: [{ type: "showFields", targetFieldIds: [] }]
  }]
}
```
- Rules belong to their trigger field; targets are any other field, referenced by editable, unique **FIELD ID** (auto: RadioButtons1, Checkbox2…).
- Action vocabulary shown is visibility-only ("show these fields" → hidden-until-true semantics at fill time).
- Field settings model observed (radio): recipient, SHOW VALUES toggle, options[] with remove/add, Required, values typography color, filled button color, FIELD ID, MERGE FIELD name, conditional rules.

### Rebuild-critical UI notes
- Clause color language: green = trigger, orange = condition, blue = action; rule mode's primary color is blue, deliberately distinct from the editor's green.
- On-canvas target picking (plus-badges + sequenced toasts) replaces any abstract field-picker list — the document itself is the selection UI.

---

## 3. Content Library architecture

### Three surfaces over one repository
1. **Highlights panel** (rail icon): quick insert. Header "Content Library highlights"; tabs **Recent** / **Featured**; "Search..." filter with a dedicated no-results state (magnifier illustration + "No results match this search term. Please try again."); 2-col grid of item cards (mini page-render thumbnail + caption like "About us: centered with video", "Advantages: three columns with icons"); pinned footer "Open Content Library".
2. **Content Library modal**: full management. Left nav: Pages / Upload file; LIBRARY → **My content**, **Shared with me**, **Made by PandaDoc**; MEDIA → Image Library, **Canva**. Search "Search and use #tags". "ITEMS" grid of cards (incl. user items "Web Design", "Untitled", and vendor samples "Sample Team Intro", "Sample Pricing Table", …).
3. **Save-to-library**: document ⋮ menu → "Add to Content Library" → modal "Add to Library" with radios "Add to an existing library item" / "Create new library item" + "Item name" input + Cancel / Add (disabled until named).

### Insert flow mechanics
- Cards multi-select with **ordered green number badges** (1, 2, …); footer swaps to "Deselect all" + "**+ Add N items**"; one click batch-inserts all selected items **appended at document end**, showing a transient "Loading..." pill, then auto-scrolls to the result; selection resets afterward.
- Items are block bundles (headings, multi-column grids, icons, videos, tables) instantiated **by value** into the doc's block tree; pagination markers ("PDF page break") apply naturally afterward.

### Implied model
```
LibraryItem { id, name, thumbnail(first-page render), tags[], content: blockTree, scope: mine|shared|vendor }
Collections: recent (usage), featured (curated), full corpus (searchable with #tags)
```
- "Add to an existing library item" implies items can aggregate content over time.
- Naming convention for curated variants: "Group: variant" ("About us: left align").

---

## 4. Cross-cutting design system (for faithful rebuild)

- **Chrome**: white top bar (title + "DOCUMENTS" pill; status "● Draft · SGD 0.00 · 📁 All documents · Updated …"; avatars + Manage; + Invite; green "Send ▾"; eye/comment/ⓘ/⋮; "? Need help"; account avatar) and a second toolbar row (pages chip, "+ Document", undo/redo, green "✎ Editing ▾" pill) that morphs into a text-format toolbar when a text block is focused.
- **Right icon rail** hosts stacked panels (Content "+", Recipients, Library, Variables, Design, Fields, Integrations, Add-ons; agreements add a "$" pricing icon); active icon = blue + vertical indicator bar; panels are ~340px, white, with caps section labels.
- **Color language**: green = editor primary/selection/confirmation; blue = rule mode & field-picking; yellow = variable tokens; per-recipient colors (orange, green, purple) border fillable fields; destructive/neutral = gray.
- **Feedback patterns**: dark charcoal toasts bottom-center (✓/ⓘ + optional inline action button + ×), inline button-morphs (Copy → ✓), row flash-highlight on creation, "Loading..." pill for async inserts.
- **Modals** share one recipe: bold left title + × right, underline-style inputs, footer "Cancel" (gray fill) + primary (green/blue) that is opacity-disabled until valid.
- **Floating dark toolbars**: block toolbar (add-row/duplicate/comment/settings/lock/trash) and field toolbar (size, "● Jane D." assignee chip, ⚡ [Edit rule], duplicate, link, sliders, trash).

---

## 5. Ten most important structural insights

1. Variables are live inline nodes matched by bracket syntax; value state flips rendering between solid-yellow token and yellow-outlined value, everywhere at once.
2. The variable registry and the canvas are two synced editors of one store; groups (CUSTOM / NOT USED) and usage badges are derived from occurrence counts, not stored categories.
3. Insertion is clipboard-driven: the product's assisted path is literally "copy the bracketed token, paste it into text."
4. Variables ≠ fields: variables merge sender data into text; fields collect recipient data, carry an assignee + identity color + Field ID + merge name + settings + rules.
5. Conditional logic is field-owned When/Equals/Show-fields; targets are chosen by clicking plus-badged fields on the real document, and rules surface back on the field ("Edit rule", "1 condition is now active").
6. Rule mode is a full-window takeover with its own (blue) primary palette and guided toast choreography — not a dialog.
7. The Content Library is one repository with three surfaces: quick highlights panel (Recent/Featured), full modal (My content / Shared / Made by PandaDoc + media + #tag search), and a save path from the document's ⋮ menu.
8. Library inserts are ordered multi-select batches, appended at document end by value, with async loading feedback.
9. A document can be captured wholesale as a named library item ("Create new library item" vs "Add to an existing library item"), with a first-page render as its thumbnail.
10. Documents nest inside Agreements (breadcrumb "Agreement 1 / JDMobbin Contract" with page-navigator sidebar including attachment rows), so library/save actions target the document node of a larger tree.
