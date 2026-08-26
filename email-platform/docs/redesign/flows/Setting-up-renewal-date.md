# Flow: Setting up renewal date (4 frames)

> Source: `pandadoc-flows/Setting-up-renewal-date/PandaDoc Web Setting up renewal date 0..3.png`
> Dark "curated by Mobbin" footer band = capture artifact.

## 1. Purpose

Configure a contract **renewal date** and optional internal owner notification. Entered from the same Info → Settings panel as auto reminders. The user opens **Renewal settings**, chooses how the renewal date is computed (not set / relative to completion / relative to a specific date), previews the resolved date, applies, and sees the summary in the RENEWAL section.

## 2. Frame-by-frame narrative

### Frame 0 — Info → Settings baseline
Identical editor chrome to the reminder flow ("JDMobbin Contract", Draft, $0.00, 3 pages, `[Client Address]` token, avatars `T5 / JD JS JS`, Manage/Invite/Send). Info panel → Settings tab shows: EXPIRATION ("Expire sent document in 60 days." / "If sent today, it will expire on Jun 21, 2024"), AUTO REMINDERS ("No auto reminders will be sent."), **RENEWAL — "No renewal set"**, DOCUMENT SEQUENCE ("No sequence applied"), RECIPIENT VIEW LANGUAGE ("English (United States)"), TAGS ("Add a tag" / "No tags yet").

### Frame 1 — Renewal settings modal (empty state)
Clicking the RENEWAL row opens a centered modal (canvas dimmed; the right panel now already shows the reminder summary "Send first reminder in 5 days via email…", i.e., this flow was captured after reminders were configured):
- Title: **Renewal settings** + X
- Body: *"Set a renewal date and enable internal renewal notifications."*
- Section label: **RENEWAL DATE**
- Radio list:
  1. **Not set** (selected)
  2. `[ 12 ]` **months from document completion date** (number input greyed/disabled while unselected)
  3. `[ 12 ]` **months from specific date** `[ April 22nd, 2024 ]` (number input + date input, both greyed placeholders)
- Section label: **NOTIFICATION EMAIL**
- Checkbox: **Notify document owner** `[ 90 ]` **days before renewal.** (unchecked; input greyed)
- Footer: `Cancel` (grey) / `Apply` (pale, disabled while nothing changed)

### Frame 2 — Option chosen, date resolved
User selected radio 3 (**months from specific date**). Changes:
- A bold preview line appears directly under RENEWAL DATE: **"Renewal date is: April 22nd, 2025"**
- Radio 3 selected (green); its inputs active: months `12`, date `April 22nd, 2024` (white background, black text)
- Radio 1 "Not set" deselected; radio 2 remains with greyed `12`
- `Apply` is now solid green

### Frame 3 — Applied summary
Modal closed; Info → Settings **RENEWAL** section now reads: *"Renewal date is set to 12 months from A[pril] 22nd, 2024."* (clipped at panel edge in the capture). No toast is visible in this frame (either none is shown for renewal or it already expired). Timestamp "Updated 4 minutes ago". Other sections unchanged (AUTO REMINDERS retains its summary sentence).

## 3. Exhaustive UI inventory

### Renewal settings modal
| Element | Exact copy / state |
|---|---|
| Title | `Renewal settings` + X |
| Description | `Set a renewal date and enable internal renewal notifications.` |
| Section 1 label | `RENEWAL DATE` (uppercase, grey, letterspaced) |
| Preview line (only when a computed option is chosen) | `Renewal date is:` **`April 22nd, 2025`** (date bold) |
| Radio 1 | `Not set` — default |
| Radio 2 | `[12] months from document completion date` — numeric input inline before text |
| Radio 3 | `[12] months from specific date` + date field placeholder/value `April 22nd, 2024` |
| Section 2 label | `NOTIFICATION EMAIL` |
| Checkbox row | `Notify document owner [90] days before renewal.` |
| Footer | `Cancel` grey ghost; `Apply` green (disabled → enabled on change) |

- Inputs inside unselected radios render greyed (disabled) with placeholder values (12 / 90 / April 22nd, 2024); selecting the radio activates them.
- Radios green when selected; modal width ~640px, same styling family as Auto reminder settings.

### RENEWAL summary states (Settings panel)
- Empty: `No renewal set`
- Configured: `Renewal date is set to 12 months from April 22nd, 2024.`

## 4. Interaction & motion details
- Same pattern as reminders: summary row → modal → Apply → sentence summary. Consistent "settings row as launcher" pattern.
- Live derived preview: choosing a relative rule immediately shows the resolved absolute date ("April 22nd, 2025") before Apply — the modal computes `specificDate + months`.
- Mutually exclusive computation modes via radios; the notification is an independent add-on checkbox.

## 5. Visual design notes
- Two-tier hierarchy inside the modal: uppercase micro-labels for groups, sentence-embedded inputs ("[12] months from …", "[90] days before renewal.") reading as natural language.
- Disabled inputs use light grey fill + grey text; active ones white fill + black text — the only cue of radio-input coupling.
- Preview line is the strongest text in the modal (bold date), placed above the radios it summarizes.

## 6. Data-model implications
```
renewal: null | {
  mode: 'months_from_completion' | 'months_from_date',
  months: int,                     // default 12
  specificDate?: date,             // when mode = months_from_date
  resolvedDate: date,              // derived, shown as preview + summary
  ownerNotification: { enabled: boolean, daysBefore: int (default 90) }
}
```
- Renewal is **internal automation** (notifies the document owner, not recipients) — distinct from expiration (which invalidates the sent doc) and from auto reminders (which nudge signers).
- "Months from document completion date" implies renewal can be armed pre-completion and resolves when the document reaches Completed status — the lifecycle needs a recorded `completedAt`.
- Summary sentences are generated strings; store the structured rule, not the sentence.
