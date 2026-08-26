# Flow: Present document (2 frames)

> Source: `pandadoc-flows/Present-document/PandaDoc Web Present document 0..1.png`
> Dark "curated by Mobbin" footer band = capture artifact.

## 1. Purpose

Switch the editor into a clean, full-width **presentation/preview mode** for reading or screen-sharing the document as recipients would see it, triggered by the eye icon in the top bar. Editing chrome (toolbar, side rails, panels, page shadows) is removed; only the document content and the top action bar remain.

## 2. Frame-by-frame narrative

### Frame 0 — Editing mode (baseline)
Standard editor for "JDMobbin Contract": status `Draft • SGD 0.00 • All documents • Updated less than a minute ago`; toolbar row (`[pages] 1`, `+ Document`, undo/redo, `✏ Editing ▾`); canvas heading "JDMobbin Contract / 2 pages" with centered `+` and `…`; white page card containing the black "M" logo block, heading "JDMobbin Web Design Agreement", and the YouTube embed ("Going down on a curved hill"). Right side: icon rail + Content panel (BLOCKS grid: Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break; FILLABLE FIELDS FOR with empty search "Start typing name or email"; field tiles Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp). Top-right: `Invite`, green `Send ▾`, eye, 💬, ⓘ, ⋮, `? Need help`, JD avatar. The **eye icon** is the entry point.

### Frame 1 — Presentation / preview mode
After clicking the eye icon (document now `$0.00`, avatars `T5 / JD JS JS` + Manage visible, "Updated 1 minute ago"):
- The **second toolbar row is gone** (no page counter, no undo/redo, no Editing selector).
- The **right icon rail and Content panel are gone**.
- The canvas background is **white edge-to-edge** — no grey backdrop, no page-card border/shadow, no "2 pages" header row.
- Content renders larger (fit-width): black logo block top-left; heading **"JDMobbin Web Design Agreement"** on a single line; plain text `[Client Address]` (no yellow token highlight in this render); the video embed spans nearly full width below.
- The top bar persists unchanged: title + `DOCUMENTS` pill + status line, avatar strip `JS JD JS`-style chips with `Manage`, `Invite`, green `Send ▾`, eye (now acting as the toggle back), 💬, ⓘ, ⋮, `? Need help`, JD avatar.

## 3. Exhaustive UI inventory

### Mode toggle
- **Eye icon** button in the top bar icon cluster (between Send and the comment icon). No separate "Present" label is visible; the eye is the sole trigger/exit.

### Presentation mode chrome
| Region | State in presentation mode |
|---|---|
| Top bar | unchanged (all actions still available: Manage, Invite, Send ▾, eye, comments, info, kebab, Need help, avatar) |
| Toolbar row 2 | removed |
| Right icon rail | removed |
| Right panel | removed |
| Canvas | white background, no page framing, fit-width typography; content scrolls vertically |
| Field/token highlights | variable tokens render as plain text (recipient-view fidelity) |

## 4. Interaction & motion details
- Single-toggle mode switch (eye on/off); no wizard, no dialog.
- Because the top bar persists, the presenter can still Send or Invite directly from presentation view.
- Scroll is continuous; pages flow as one column without visible page breaks in this capture.

## 5. Visual design notes
- Presentation mode ≈ "recipient view": same content, enlarged scale (heading fits one line vs two in the editor), highlight chrome for tokens/fields suppressed.
- Removing the grey canvas + card shadow is the main cue distinguishing modes; everything else is subtraction, no new UI.

## 6. Data-model implications
- Pure view-state toggle (`mode: editing | viewing/presenting`) — no persistence, no document mutation (timestamp unchanged semantics).
- Rendering pipeline must support two renderers over the same block model: editor render (tokens highlighted, fields outlined, page cards) and clean render (recipient-fidelity), the same renderer later reused for the public signing view and PDF export.
- The `Editing ▾` dropdown in the toolbar (seen in other flows) suggests mode is a document-view enum also containing e.g. suggesting/viewing variants; the eye is a shortcut into the view mode.
