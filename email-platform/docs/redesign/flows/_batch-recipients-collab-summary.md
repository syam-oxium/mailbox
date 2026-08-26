# Batch summary — Recipients & Collaboration in the PandaDoc editor

Covers: `Adding-a-recipient.md`, `Changing-signer.md`, `Inviting-a-collaborator.md`, `Adding-a-comment.md`, `Turning-on-suggest-edits.md`, `Sending-a-message.md`.

---

## 1. Recipient management architecture

**Two participant classes, one document.**
- **Recipients** take part in the *signing workflow*: roles observed are **Signer** (owns fields; red tag) and **CC** (no fields; gray tag) — the default role on add is CC, and Signer is acquired by owning signature fields or by explicit replacement. Approvers exist implicitly via the document-level "Approval required" step.
- **Collaborators** take part in *authoring*: access levels **Owner**, **Can edit**, **Can view and comment**. They never appear in signing; external collaborators are free up to a quota (20), and granting **edit** requires a paid Standard license (upgrade gate, optional "Invite as workspace member" escalation).

**Entry points.**
- Right-rail **people icon** → **Recipients panel** (tooltip: "Manage recipients and recipient groups").
- Header **Invite** button → menu with exactly two typed paths: *Recipient — "Can sign document and receive a copy"* vs *Collaborator — "Can edit, view, and comment on document"*.
- Header **avatar stack + Manage pill** mirrors state: `collaborators / recipients` with a literal "/" separator.

**Recipients panel structure** (single scrolling panel):
1. helper copy → 2. type-ahead search (directory contacts + "Add <query> as recipient" free-entry + recipient-group variant) → 3. recipient rows (avatar, bold name, inline role tag, truncated email) → 4. **Set signing order** toggle (+ⓘ) → 5. **Approval required** toggle → 6. **RECIPIENT PERMISSIONS**: Document forwarding, Signature forwarding, Suggest edits, Resolve suggested edits (dependent/disabled), Download, Attach a PDF to email.

**Per-recipient drill-in** (row click → level-2 "Recipient settings" panel with back chevron): identity block; actions **Edit personal details / Change signer / Remove from document**; per-recipient toggles **Recipient verification** and **Qualified electronic signature**.

**Change signer** is a dedicated transaction (modal): pick replacement (contacts, "Add new signer", "Add recipient group"), optional **"Keep <old> as CC recipient."** checkbox, confirm button gated on selection; result = role transfer + field reassignment + toast "<old> has been replaced as a signer by <new>." and old signer demoted to CC when kept.

**Feedback pattern** everywhere: bottom-docked dark toast with green check ("<name> has been added as a recipient.", "Collaborator added.", replacement message), instant header-stack update.

---

## 2. Collaboration architecture (comments / suggestions / messages)

Three collaboration channels share one visual language (cream/amber cards, avatar-led rows, @mentions, "Private" audience control) but differ in anchoring and lifecycle:

| Channel | Anchor | Lifecycle | Entry point |
|---|---|---|---|
| **Comment** | a document block (amber outline on the block; card in the right page gutter) | open → Resolve → resolved list → Re-open | block toolbar's comment icon (dark floating toolbar on block selection) |
| **Suggestion** (suggest edits) | inline document content (recipient-made) | governed by Workflow "Suggest edits" step; resolved alongside comments | Workflow panel toggle → mode modal (Use PandaDoc / Use Microsoft Word) → "Set up" |
| **Chat message** | none (document-scoped stream) | permanent conversation, grouped bubbles | header speech-bubble icon → Chat panel |

**Comments.** Composer placeholder "Comment privately or add @mention"; footer `Private ▾ / Cancel / Comment`; posting yields a thread card (author, relative timestamp, green **Resolve** link, ⋮ kebab, reply row "Reply to private comment..."). Resolved threads live in a dedicated **"Resolved comments/suggestions"** panel with an "All ▾" filter, a system entry "Marked as resolved", and a **Re-open** link — comments and suggestions share this review surface.

**Suggest edits** is enabled per document from the **Workflow** timeline (Draft → *Approved(opt)* → Sent → Viewed → *Suggest edits(opt)* → Completed → Waiting for payment → Paid). Turning it on forces a mode decision first (native inline suggestions vs Word download/upload round-trip); the recipient-permission toggles "Suggest edits"/"Resolve suggested edits" in the Recipients panel are the per-recipient projection of the same capability.

**Chat.** Document-private team messaging with an empty state ("No conversations yet / Start one by adding a new message"), composer "Post private message..." with `Private ▾ / Cancel / Send`, cream bubbles, message grouping, and cross-party replies.

**Mentions are user references, not text.** `@` opens a participant picker (recipients + collaborators); a mention initially renders as the raw email (`@t57987149@gmail.com`) and later re-renders as the user's display name (`@TomLee`) once the account has one — store IDs, resolve names at render, notify on mention.

---

## 3. How it all surfaces in the editor chrome

- **Global header** is the collaboration hub: avatar stack + **Manage** pill (participants), **Invite** (typed invite menu), **Send ▾** (workflow trigger), preview eye, **chat** toggle (blue when open), ⓘ, ⋮, help, self-avatar. Status line carries state + price + folder + relative "Updated …".
- **Right icon rail** (per-tool panels swapped in place, active icon = blue tint + edge bar): `+` Content (blocks & fillable fields per assignee), people (Recipients), variables, fields, palette/Design (notification dot), **Workflow**, link, `$` payments (when relevant), integrations. **Chat is the exception** — it opens from the header and replaces the whole right region including the rail.
- **Canvas** hosts anchored collaboration: floating dark block toolbar (insert/insert-block/**comment**/properties/lock/trash) on block selection; amber anchor highlight + right-gutter thread cards; bottom-docked toasts; the second toolbar row context-switches into a full text-format toolbar when a text block is selected (with a style inspector panel, e.g. "Headings").
- **Color system**: participant tints (orange JD, purple/pink JS, yellow-green JS, tan T5/TL) reused across avatars, field assignment and mentions; role tags Signer=red / CC=gray; workflow-state colors gray/orange/blue/purple/teal/green; collaboration surfaces cream/amber vs white document vs gray panels; PandaDoc green for primary/positive, blue for comment/chat primaries.

---

## 4. Ten structural insights for a rebuild

1. Recipients (signing) and collaborators (authoring) are disjoint models joined only by the document and the header stack's `collab / recip` rendering.
2. Role is behavior-derived: CC by default, Signer via field ownership or explicit "Change signer"; the replace operation atomically transfers fields and optionally demotes the old signer to CC.
3. Document-level settings (signing order, approval, permission toggles incl. dependent "Resolve suggested edits") live in the Recipients panel; per-recipient security (verification, QES) lives in the drill-in.
4. All people pickers are one component: type-ahead directory + free-email entry + "Add new …"/group actions (recipient search, change-signer, collaborator invite, mentions).
5. Licensing is enforced at the permission boundary (view/comment free with a 20-external quota; edit requires a Standard seat) with an in-flow upgrade dialog.
6. Comments are block-anchored margin notes with a resolve lifecycle; chat is unanchored document messaging; suggestions are recipient edits — all three share mention, privacy and card styling.
7. Mentions and identities are ID-based and re-render as profiles evolve (email → display name).
8. The Workflow panel models the document state machine with optional toggle-card steps; enabling an optional step requires configuration first (modal), and its caption records the chosen mode.
9. Every mutation gives triple feedback: panel state, header avatar stack, and a bottom toast.
10. The right panel is a single swap-in-place region driven by the rail (level-2 panels use a back chevron); only Chat bypasses it via the header.
