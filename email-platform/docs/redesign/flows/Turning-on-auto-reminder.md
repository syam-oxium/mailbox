# Flow: Turning on auto reminder (5 frames)

> Source: `pandadoc-flows/Turning-on-auto-reminder/PandaDoc Web Turning on auto reminder 0..4.png`
> The dark "PandaDoc … curated by Mobbin" footer band is a capture artifact, not product UI.

## 1. Purpose

Enable automatic follow-up reminders for signers of a document. The user opens the document's **Info → Settings** panel, opens **Auto reminder settings**, toggles reminders on, picks a delivery method (Email vs Text/SMS), sets the first-reminder delay and an optional repeat cadence, applies, and sees the summary reflected in Settings plus a confirmation toast.

## 2. Frame-by-frame narrative

### Frame 0 — Info panel, Settings tab (baseline)
Editor for "JDMobbin Contract" (Draft, $0.00, 3 pages, `[Client Address]` token visible, avatar strip `T5 / JD JS JS` + Manage). The right sidebar is the **Info** panel (opened via the top-bar ⓘ icon):
- Header: `ⓘ Info`
- Document thumbnail (mini render of page 1) + `JDMobbin Contract` + `● Draft`
- Tabs: `Details` | `Latest activity` | **`Settings`** (active, dark underline)
- Settings sections (uppercase grey labels, hairline separators):
  - **EXPIRATION** — "Expire sent document in 60 days." / grey: "If sent today, it will expire on Jun 21, 2024"
  - **AUTO REMINDERS** — "No auto reminders will be sent."
  - **RENEWAL** — "No renewal set"
  - **DOCUMENT SEQUENCE** — "No sequence applied"
  - **RECIPIENT VIEW LANGUAGE** — "English (United States)"
  - **TAGS** — `🔍 Add a tag` input; below: "No tags yet"

### Frame 1 — Auto reminder settings modal (off state)
Clicking the AUTO REMINDERS row opened a centered modal over the dimmed canvas:
- Title: **Auto reminder settings** + X
- Body: *"Automatically send reminders to signers until a document is completed or expired."*
- Toggle switch (OFF, grey) labeled **"Turn on/off auto reminders"**
- Footer: `Cancel` (grey) / `Apply` (pale, effectively disabled-looking)

### Frame 2 — Toggle ON, options revealed
The toggle is now ON (green). A bordered options box appears beneath it:
- **Delivery method** (bold): radio **Email** (selected, green) / radio **Text (SMS)**
- divider
- **First reminder** (bold): inline sentence `Send in [ 5 ] days` (number input, grey fill)
- divider
- Checkbox **Repeat reminders** (unchecked)
- Footer: `Cancel` / **`Apply`** (now solid green)

### Frame 3 — Repeat reminders enabled
The **Repeat reminders** checkbox is checked (green). A new inline row appears under it: `Every [ 7 ] days` (number input). All else identical; `Apply` solid green. (Timestamp now "Updated 3 minutes ago".)

### Frame 4 — Applied: summary + toast
Modal closed. A dark snackbar toast sits bottom-center over the canvas: ✅ **"Auto reminder settings have been saved."** with an X dismiss. The Info→Settings **AUTO REMINDERS** section now reads: *"Send first reminder in 5 days via email, [t]… further reminders every 7 days until the… document is completed or expired."* (text clipped by panel edge in capture). Other sections unchanged.

## 3. Exhaustive UI inventory

### Info panel
- Trigger: ⓘ icon in the top bar (icon row: eye, 💬, ⓘ, ⋮).
- Panel header `ⓘ Info`; below, 72px thumbnail card + doc title + status dot/label.
- Tab bar: `Details`, `Latest activity`, `Settings` — active tab bold with 2px dark underline.
- Each section: 12px uppercase grey label, 4–8px gap, one or two lines of 15px body text (primary black line + secondary grey line), 1px divider between sections.
- TAGS: leading 🔍 icon inside borderless underlined input, placeholder "Add a tag"; empty-state line "No tags yet".

### Auto reminder settings modal
| Element | Text / state |
|---|---|
| Title | `Auto reminder settings` (20px bold) + X top-right |
| Description | `Automatically send reminders to signers until a document is completed or expired.` (2 lines, grey-black) |
| Master toggle | pill switch; OFF = grey, ON = green; label right: `Turn on/off auto reminders` |
| Options container | only when ON; 1px grey border, 4px radius, padding ~24px |
| Delivery method | heading bold; radios stacked: `Email` (default selected), `Text (SMS)` |
| First reminder | heading bold; sentence `Send in` + boxed numeric input (default `5`, grey background, ~100px) + `days` |
| Repeat reminders | checkbox + bold label; when checked reveals `Every` + numeric input (default `7`) + `days` |
| Footer | `Cancel` grey ghost left; `Apply` right — pale/disabled until a change is valid, then solid green |

### Toast
Dark charcoal rounded snackbar, left green check-in-circle icon, white text "Auto reminder settings have been saved.", white X at right; anchored bottom-center over content; auto-dismiss + manual dismiss.

## 4. Interaction & motion details
- Entry point is a **click on the settings summary row** (the AUTO REMINDERS block acts as a button) — settings rows are summaries that open dedicated modals.
- Progressive disclosure: master toggle reveals the options container; the repeat checkbox reveals its cadence input.
- `Apply` is the single commit; `Cancel`/X abandons. Confirmation = toast + updated summary text (no page navigation).
- Modal is centered, canvas dimmed, Info panel remains visible (undimmed) to the right.

## 5. Visual design notes
- The Settings tab is a read-only dashboard of automation state; every value is phrased as a human sentence ("No auto reminders will be sent." → "Send first reminder in 5 days via email…"). Rebuild should generate these sentences from the model.
- Numeric steppers are plain boxed inputs (no +/- buttons), grey filled.
- Green = affirmative/toggle-on; toasts dark with green check.

## 6. Data-model implications
Reminder schedule model per document:
```
autoReminders: {
  enabled: boolean,
  channel: 'email' | 'sms',
  firstReminderDays: int (default 5),   // days after send
  repeat: { enabled: boolean, everyDays: int (default 7) } | null
}
```
- Reminders run only until terminal states — "completed or expired" — implying document lifecycle statuses Draft → Sent → (Viewed) → Completed, plus Expired via the EXPIRATION setting (60-day default with computed expiry date preview "If sent today, it will expire on Jun 21, 2024").
- Settings live alongside sibling automations on the document: expiration, renewal, document sequence, recipient view language, tags — one settings object with independent modals per concern.
