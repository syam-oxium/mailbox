# Email Platform (Workspace-class) — Frontend UI/UX & Accessibility Requirements Specification

> *Targets the standalone platform defined in Document 1 v2.0 (our APIs, not Google's). Covers the shared/team-mailbox application plus deliverability, quarantine, and admin (incl. genesis super-admin) surfaces.*

> **Document 2 of 2.** This document specifies the **frontend application** that the team uses to operate the shared mailbox — its information architecture, interaction design, component system, and a **first-class WCAG 2.2 AA accessibility specification**. It consumes the backend capabilities defined in *Document 1 — System & Backend Requirements* (referenced as `SYS-*`). Where this document references a backend capability, it cites the relevant `SYS-*` ID.

---

## 0. Document Control

| Field | Value |
|---|---|
| Document title | Team Shared Mailbox — Frontend UI/UX & Accessibility Requirements Specification |
| Version | 2.2 (Draft for review) — aligns to Document 1 v2.2: full Google→our-component conversion; the UI must expose the **complete CAP-MBX end-user feature set** plus the new full **calendar (CAP-CAL §4.15)** and **contacts (CAP-CON §4.16)** sub-systems — see §5.6 / UI-LABEL-004/005/006. Retains v2.1/v2.0/v1.1 additions. |
| Status | **DRAFT — not baselined.** All requirements `Proposed` until reviewed (see §15). |
| Primary audience | Frontend engineers, UX/UI designers, accessibility specialist, product owner, QA |
| Scope boundary | The user-facing client (shared-inbox workspace, composer, assignment/collaboration, search, settings, admin surfaces). **Excludes** mail transport, authentication, and infrastructure (Document 1). |
| Decision dependency | The **build vs. buy** decision in `SYS-SMB-001` governs how much of this document is *built* vs. *configured*. See §1.3. |
| Accessibility target | **WCAG 2.2 Level AA** as the mandatory conformance baseline, with selected AAA criteria adopted where low-cost and high-value. |

### 0.1 Requirement structure (consistent with Document 1)

Each UI capability in §5 follows the same eight-part structure the user requested — *objective → features → technology/stack → technical dependencies → interaction & UX → accessibility → how it works together (results) → results (categorized) → acceptance criteria* — adapted for the frontend by adding an explicit **Accessibility** block to every feature (accessibility is not a separate phase; it is a property of each component).

```
UI-XXX  Capability name
  ├─ Objective ................ the user outcome this surface produces
  ├─ Features ................. the discrete UI functions
  ├─ Technology / stack ....... framework, libraries, design-system primitives
  ├─ Technical dependencies ... backend APIs (SYS-*) and prerequisites consumed
  ├─ Interaction & UX flow .... how a user moves through it; states
  ├─ Accessibility ............ WCAG criteria, keyboard, SR/ARIA, focus, contrast
  ├─ Results (categorized) .... Usability / Accessibility / Efficiency / Trust /
  │                              Error-resilience
  └─ Acceptance criteria ...... testable, including a11y pass conditions
```

### 0.2 Keyword convention
**MUST / SHOULD / MAY** as in Document 1 (RFC 2119 style). For accessibility, **MUST = required for WCAG 2.2 AA conformance**; failing a MUST is a release blocker.

### 0.3 Requirement ID scheme
`UI-<AREA>-<n>` where `<AREA>` ∈ {PRIN (Principles), IA (Information Architecture), SHELL (App Shell), QUEUE (Inbox/Queue), THREAD (Conversation), COMP (Composer), COLLAB (Assignment/Collaboration), LABEL (Labels/Filters), SEARCH (Search), SEC (Security UI), NOTIF (Notifications/Realtime), SET (Settings/Admin), STATE (Empty/Error/Loading), A11Y (Accessibility spec), DS (Design System), RWD (Responsive), PERF (Performance), I18N (Internationalization)}.

---

## 1. Objective & Purpose

### 1.1 Product objective
Provide an interface in which a **team operates a single shared email address efficiently and accountably** — reading, assigning, responding, collaborating, and resolving — such that **nothing is dropped, nothing is answered twice, and every person (including those using assistive technology) can do the work with equal effectiveness.**

### 1.2 Why the frontend is decisive (critical framing)
Document 1 establishes that **native Google shared-mailbox tooling lacks collision detection, assignment workflow, internal notes, and analytics** (`SYS-SMB`, RISK-04). **Those gaps are frontend/UX gaps.** The value of a dedicated frontend — whether a third-party product (Hiver/Front/Help Scout) or a custom build on the Gmail API — is almost entirely in the **interaction layer**: showing who owns a conversation, preventing two people replying at once, surfacing SLA state, and making collaboration visible. This document therefore treats **collision prevention, ownership clarity, and accessibility** as the three pillars of success.

### 1.3 Build vs. buy — how this document is used
Per `SYS-SMB-001`, the team selects one of:
- **(A) Configure a third-party product** (Hiver/Front/Help Scout). → This document becomes an **evaluation & acceptance checklist**: every requirement is a question to score the candidate product against (does it meet UI-QUEUE-003 collision detection? UI-A11Y conformance? etc.).
- **(B) Build a custom client** on the Gmail API. → This document is the **build specification**.
- **(C) Use native Gmail/Groups only.** → This document defines the **gap list**: requirements native Gmail cannot meet (collision detection, assignment analytics, SLA timers), which the org must accept as risks or mitigate operationally.

**Every requirement below is written to serve all three readings.** A `[BUILD]` tag marks requirements only relevant when building custom; a `[BUY-EVAL]` tag marks ones that are primarily product-evaluation criteria; untagged requirements apply to any frontend.

### 1.4 Definition of success
The frontend succeeds when:
1. A user can identify, at a glance, **which conversations are theirs, unassigned, or owned by someone else** (ownership clarity).
2. The system **prevents or clearly warns** when two users act on the same conversation (collision prevention).
3. **Keyboard-only and screen-reader users** can perform every core task with equivalent efficiency (accessibility).
4. Response actions are **fast** (minimal clicks, keyboard-driven, no dead time) (efficiency).
5. **Errors and empty/loading states** give direction, never dead ends (resilience).

---

## 2. Scope

### 2.1 In scope
- Application shell, navigation, and layout (desktop + responsive).
- Shared inbox/queue list with ownership, status, and collision indicators.
- Conversation/thread reading view.
- Composer (reply, send-as the team address, templates, mail merge entry points).
- Assignment & collaboration UI (assign, reassign, internal notes, @mentions, collision detection, presence).
- Labels/tags and filter management UI.
- Search & filtering UI.
- Security-related UI (confidential mode controls, CSE indicators, sensitivity/DLP warnings as surfaced to the user).
- Notifications and real-time update behavior.
- Settings (user-level) and the admin-facing surfaces that affect mailbox operation.
- Empty/loading/error states and onboarding.
- A complete **WCAG 2.2 AA accessibility specification** (§11).
- **Deliverability & sender-reputation dashboard** (UI-DELIV), **inbound quarantine/spam review** (UI-QUAR), and the **admin module interface** (UI-ADM) — the front ends for the backend CAP-DEL/CAP-INB/CAP-WAM capabilities.
- Design-system/component requirements (§12).
- Responsive/cross-platform, performance, and i18n requirements (§13–§14).

### 2.2 Out of scope
- Mail transport, MX/SPF/DKIM/DMARC, infrastructure, tier selection → Document 1.
- The visual brand identity exploration (palette/typeface selection) is **guided** here but finalized in a design phase; this doc specifies *requirements and constraints*, not the final pixel comps.
- Native mobile app architecture beyond responsive web + PWA considerations (a dedicated native app, if pursued, inherits these requirements).

### 2.3 Assumptions
- A backend conforming to Document 1 exists or will exist (authenticated sending, shared-mailbox mechanism, APIs).
- For `[BUILD]`: Gmail API access with appropriate OAuth scopes (`SYS-INT`), and the org accepts the CASA/verification obligations for restricted scopes.
- Users span a range of abilities, devices, and contexts (desk + mobile + assistive tech).

---

## 3. Design Principles (UI-PRIN)

These principles are **normative** — they are the tie-breakers for every later decision.

| ID | Principle | What it means in practice |
|---|---|---|
| UI-PRIN-001 | **Ownership is always visible.** | At every level (list, thread, notification) it is unambiguous who owns an item. No conversation is silently un-owned. |
| UI-PRIN-002 | **Prevent collisions before they happen.** | Presence and "X is replying" indicators appear *before* a duplicate reply is sent; the system warns, and ideally soft-locks, on concurrent action. |
| UI-PRIN-003 | **Keyboard-first, mouse-optional.** | Every action has a keyboard path and a visible shortcut. Power users never need the mouse; AT users get the same affordances. |
| UI-PRIN-004 | **Accessibility is a property, not a phase.** | WCAG 2.2 AA is satisfied per-component (§11), verified in CI, not retrofitted. |
| UI-PRIN-005 | **Speak the user's language.** | Labels name what the *user* controls ("Assign to", "Resolve"), never system internals ("mutate label", "webhook"). (Per the writing guidance: active voice, sentence case, consistent verbs end-to-end.) |
| UI-PRIN-006 | **States are designed, not defaulted.** | Loading, empty, error, offline, and permission-denied states each give direction. Errors explain what happened and how to fix it; empty screens invite action. |
| UI-PRIN-007 | **Reduce time-to-respond.** | Minimize clicks and context switches per reply; default to the common path; surface templates/snippets inline. |
| UI-PRIN-008 | **Restraint in motion and decoration.** | Motion serves comprehension (state change, focus), respects `prefers-reduced-motion`, and never blocks the task. |
| UI-PRIN-009 | **Trust through transparency.** | Security/sensitivity states (confidential mode, CSE, DLP warnings) are shown plainly; the user is never surprised by what a control does. |
| UI-PRIN-010 | **Consistency is learnability.** | One action keeps one name and one icon throughout; the button that says "Send" produces a "Sent" confirmation. |

---

## 4. Information Architecture & Personas

### 4.1 Personas (drive prioritization)
| Persona | Goal | Frontend implication |
|---|---|---|
| **Agent / team member** | Triage and answer quickly; never step on a colleague | Fast queue, clear ownership, collision warnings, keyboard shortcuts |
| **Supervisor / team lead** | Oversee load, SLAs, reassign, report | Assignment overview, SLA timers, analytics, bulk reassign |
| **Admin** | Configure access, labels, rules, security | Settings surfaces; ties to `SYS-ADM` |
| **Assistive-technology user (cross-cutting)** | Do all of the above with a screen reader / keyboard / switch / magnifier | Full §11 conformance — **not a separate persona to be deprioritized; overlaps all roles** |
| **Mobile/occasional user** | Handle items on the go | Responsive/PWA parity for core actions |

### 4.2 Top-level information architecture (UI-IA)
```
┌── App shell ──────────────────────────────────────────────┐
│ [Global nav]   [Search]            [Presence] [User menu]  │
│ ┌─────────┬───────────────────────┬─────────────────────┐ │
│ │ Folders │ Conversation queue    │ Conversation / pane │ │
│ │ & views │ (list)                │ (reading + compose) │ │
│ │         │                       │                     │ │
│ │ • Mine  │ ▸ owner · status ·    │  thread             │ │
│ │ • Unassigned │  SLA · collision │  ─────────          │ │
│ │ • All   │ ▸ ...                 │  [internal notes]   │ │
│ │ • Closed│                       │  [composer]         │ │
│ │ • Labels│                       │                     │ │
│ └─────────┴───────────────────────┴─────────────────────┘ │
└───────────────────────────────────────────────────────────┘
```

| ID | Requirement |
|---|---|
| UI-IA-001 (MUST) | Provide canonical views: **Mine**, **Unassigned**, **All (open)**, **Closed/Resolved**, plus **Labels/tags**. These map to ownership/status state from the backend/tool. |
| UI-IA-002 (MUST) | A three-region layout (navigation / list / detail) on desktop, collapsing responsively (§13). Region order and roles are consistent. |
| UI-IA-003 (MUST) | Each region is a **landmark** with a programmatic role and accessible name (§11) so AT users can jump between them. |
| UI-IA-004 (SHOULD) | View state (selected folder, filters, sort) is **deep-linkable** so a conversation/view can be shared and restored. |
| UI-IA-005 (MUST) | Navigation labels follow UI-PRIN-005 (user vocabulary), are consistent, and never change wording between nav and page. |

---

## 5. Functional UI Requirements

> Each capability uses the §0.1 structure. `[BUILD]` / `[BUY-EVAL]` tags per §1.3.

---

### 5.1 UI-SHELL — Application Shell & Navigation

**Objective.** Give every user a stable, learnable frame with global navigation, search, presence, and account controls, fully operable by keyboard and AT.

**Features.** Global navigation (views/folders), global search entry, presence/online indicator for teammates, user/account menu, notifications entry, responsive collapse.

**Technology / stack.** `[BUILD]` SPA framework (e.g., React/Vue) with an accessible routing layer; a design-system shell (app bar, nav rail, panes) built on accessible primitives (see UI-DS); `prefers-reduced-motion`-aware transitions. `[BUY-EVAL]` The product's shell is assessed against the same criteria.

**Technical dependencies.** Auth/session from `SYS-SEC` (2SV/OAuth); user/role from `SYS-ADM`; presence data from the realtime layer (UI-NOTIF).

**Interaction & UX flow.** App loads → focus lands on a logical first element (skip-link target / main heading) → user navigates regions via keyboard landmarks or visible nav → selecting a view updates the list region → URL updates (UI-IA-004).

**Accessibility.**
- MUST provide a **"Skip to main content"** link as the first focusable element (WCAG 2.4.1 Bypass Blocks).
- MUST expose regions as **landmarks** (`banner`, `navigation`, `main`, `complementary`) with unique accessible names (1.3.1, 2.4.1).
- MUST maintain a **visible focus indicator** meeting **2.4.11 Focus Not Obscured** and **2.4.13 Focus Appearance** (WCAG 2.2).
- Navigation MUST be operable by keyboard with logical order (2.1.1, 2.4.3); current view indicated via `aria-current` (4.1.2).
- Any nav that collapses into a menu MUST follow the disclosure/menu ARIA pattern with correct roles/states.

**Results (categorized).**
- *Usability*: Stable mental model; users orient instantly.
- *Accessibility*: Landmark + skip-link navigation; keyboard parity.
- *Efficiency*: One keystroke to search; fast view switching.

**Acceptance criteria.**
- `UI-SHELL-001` (MUST) Skip-link present, first in tab order, moves focus to main.
- `UI-SHELL-002` (MUST) All shell controls reachable and operable by keyboard; visible focus throughout.
- `UI-SHELL-003` (MUST) Landmarks present and uniquely named; verified with a screen reader.
- `UI-SHELL-004` (SHOULD) Shell transitions respect reduced-motion.

---

### 5.2 UI-QUEUE — Shared Inbox / Conversation Queue (list) — **CRITICAL**

**Objective.** Present the shared stream as a scannable, sortable, filterable list where **ownership, status, SLA, and collision risk are immediately legible**, enabling fast, conflict-free triage. This is the heart of the product (UI-PRIN-001/002).

**Features.**
- Conversation rows showing sender, subject, snippet, time, **owner/assignee**, **status** (open/pending/resolved), **label/tags**, **SLA/age**, unread state.
- **Collision indicators** — visual presence of who is viewing/replying (UI-PRIN-002).
- Sort (newest, oldest, SLA-due), filter (view, label, assignee, status), bulk select.
- Bulk actions (assign, label, resolve, archive).
- Pagination / virtualized infinite scroll.

**Technology / stack.** `[BUILD]` Virtualized list for performance (UI-PERF); realtime presence channel (WebSocket/SSE) for collision/presence; optimistic UI for actions with rollback; design-system list/row components. `[BUY-EVAL]` Score the product's list on the same dimensions, **especially collision detection** which native Gmail lacks.

**Technical dependencies.** Conversation/threads + assignment/status data (from third-party tool's model, or `[BUILD]` Gmail API messages/threads + an app-side assignment store); presence from realtime layer; labels from `SYS`/tool.

**Interaction & UX flow.** User selects a view (Mine/Unassigned/All) → list renders with ownership/status badges → presence dots show teammates viewing an item → selecting a row opens it in the detail pane and **announces ownership/collision state** → bulk-select enables multi-item actions → actions apply optimistically with toast confirmation and undo.

**Accessibility.**
- The list MUST use a correct semantic pattern: either a **`grid`/`table`** (if columnar with cell navigation) or a **`listbox`/list of articles** — chosen deliberately and implemented with the matching ARIA pattern and keyboard model (Arrow keys to move, Enter to open). (1.3.1, 2.1.1, 4.1.2)
- Each row MUST have an **accessible name** that conveys sender, subject, owner, status, and unread state to a screen reader — not just visual badges (1.1.1, 1.3.1). Information MUST NOT be conveyed by **color alone** (1.4.1) — pair color with text/icon+label (e.g., status chip text, owner name).
- **Collision/presence** MUST be announced to AT via an `aria-live="polite"` region (e.g., "Sam is now viewing this conversation"), not only a colored dot (4.1.3 Status Messages).
- Bulk-select checkboxes MUST be real, labeled controls; "select all" state (including indeterminate) MUST be programmatically exposed.
- SLA/age and unread MUST be text-perceivable, not purely a bold weight or color.
- Sort/filter controls MUST be keyboard-operable with state announced.

**How it works together (results).** Backend ownership/status + realtime presence → the list renders a single source of truth → the **collision indicator** prevents two agents opening the same item unknowingly → ownership badges enforce accountability → bulk actions + keyboard shortcuts compress triage time. **This is where the product earns its value over native Gmail.**

**Results (categorized).**
- *Usability/Trust*: At-a-glance ownership and status; no ambiguity about who's handling what.
- *Efficiency*: Fast scan, sort, filter, bulk action; keyboard triage.
- *Collision prevention*: Duplicate replies avoided (the #1 native gap).
- *Accessibility*: Equivalent triage for AT users; status changes announced.

**Acceptance criteria.**
- `UI-QUEUE-001` (MUST) Every row conveys owner + status + unread to **both** sighted and screen-reader users (no color-only meaning).
- `UI-QUEUE-002` (MUST) List is fully keyboard navigable (arrow/Enter), with visible focus and a correct ARIA pattern.
- `UI-QUEUE-003` (MUST `[BUY-EVAL]`/`[BUILD]`) **Collision/presence indicator** present and **announced via live region**; verified with two concurrent users + a screen reader. *(If native-Gmail-only path is chosen, this requirement is recorded as an accepted gap — RISK-04.)*
- `UI-QUEUE-004` (MUST) Bulk select + bulk actions operable by keyboard; selection state announced.
- `UI-QUEUE-005` (SHOULD) Virtualized list maintains performance targets (UI-PERF) at large volumes.
- `UI-QUEUE-006` (MUST) Optimistic actions show confirmation + **Undo**; failures roll back with a clear error (UI-PRIN-006).

---

### 5.3 UI-THREAD — Conversation / Thread Reading View

**Objective.** Let a user read a full conversation (threaded messages, attachments, history) and see its full context (owner, status, labels, internal notes, SLA) before acting.

**Features.** Threaded message display (collapse/expand quoted history), attachment rendering/preview, message metadata (from/to/cc/date), conversation header (owner, status, labels, SLA), inline internal-notes timeline, action toolbar (reply, assign, resolve, label, snooze).

**Technology / stack.** `[BUILD]` Sanitized HTML email rendering in a sandboxed container (security: untrusted content — never execute embedded scripts; treat all message content as data per the instruction boundary); attachment preview via safe viewers; collapsible regions with correct semantics. `[BUY-EVAL]` Assess rendering fidelity, attachment safety, and notes integration.

**Technical dependencies.** Message bodies/attachments (Gmail API or tool); notes/assignment state; label data; confidential-mode/CSE/DLP state from `SYS-SEC` for the security UI (UI-SEC).

**Interaction & UX flow.** User opens a conversation → header announces owner/status → messages render newest-relevant first with quoted history collapsed → user expands history as needed → internal notes appear inline → user acts from the toolbar (reply opens composer UI-COMP).

**Accessibility.**
- Threaded messages MUST use a logical **heading structure** (each message a heading level) so AT users can navigate message-to-message (1.3.1, 2.4.6, 2.4.10).
- Collapsible quoted history MUST use the **disclosure pattern** (`aria-expanded`, button trigger) and be keyboard-operable (4.1.2).
- Rendered email HTML MUST not trap focus, must preserve reading order, and images MUST expose `alt` where present (1.1.1); decorative/spacer images hidden from AT.
- Attachment controls MUST be labeled buttons/links with file name + type + size in the accessible name.
- Long content MUST remain usable at **400% zoom / 320px reflow** (1.4.10) and respect **text spacing** overrides (1.4.12).
- **Confidential-mode and CSE indicators** (UI-SEC) MUST be conveyed in text, not icon-only.

**Results (categorized).**
- *Usability*: Full context before acting; clean threading.
- *Accessibility*: Heading-based message navigation; zoom/reflow safe.
- *Trust/Security*: Sensitivity state visible; untrusted content sandboxed.

**Acceptance criteria.**
- `UI-THREAD-001` (MUST) Messages navigable by heading with a screen reader; quoted history is a keyboard-operable disclosure.
- `UI-THREAD-002` (MUST) Email HTML rendered safely (no script execution), reading order preserved, images `alt`-handled.
- `UI-THREAD-003` (MUST) Header conveys owner/status/labels/SLA in text.
- `UI-THREAD-004` (MUST) Usable at 400% zoom and 320 px reflow without loss of content/function.

---

### 5.4 UI-COMP — Composer (reply / send-as / templates / mail merge)

**Objective.** Let a user compose and send a reply **from the team address**, with templates, attachments, and formatting, quickly and accessibly — and surface any sending constraints (limits, DLP, confidential mode) before send.

**Features.** Rich-text composer, **send-as the shared/team address** (UI-PRIN ties to `SYS-SMB-003`), recipient fields (to/cc/bcc) with validation, attachments, **templates/canned responses** insertion, **confidential mode** toggle (UI-SEC), **mail-merge/multi-send** entry (where applicable), send / send-and-resolve, draft autosave.

**Technology / stack.** `[BUILD]` Accessible rich-text editor (with a real textarea fallback and full keyboard support — many RTEs are inaccessible; this MUST be verified), send via Gmail API/tool respecting `SYS-NFR-001` limits, draft persistence. `[BUY-EVAL]` Evaluate the product's composer for keyboard/SR support, send-as correctness, and limit handling.

**Technical dependencies.** Send capability (`SYS-INT`, respecting sending limits `SYS-NFR-001`); send-as identity (`SYS-SMB`); templates store; DLP/confidential-mode behavior (`SYS-SEC`).

**Interaction & UX flow.** User clicks Reply → composer opens with **from = team address** preselected and clearly labeled → user writes/inserts a template → adds attachments → optionally toggles confidential mode → **Send** (or Send & resolve) → optimistic send with confirmation; on DLP block/warn, a clear inline message explains and offers the path forward (UI-PRIN-006/009).

**Accessibility.**
- The composer MUST be **fully keyboard operable** including formatting controls (toolbar as a proper toolbar widget with arrow-key navigation), with no keyboard trap (2.1.1, 2.1.2).
- All fields MUST have **programmatic labels** (`<label>`/`aria-label`), and errors MUST be associated via `aria-describedby` and announced (3.3.1 Error Identification, 3.3.3 Error Suggestion, 4.1.3).
- **Required fields** and formats MUST be indicated in text, not color/asterisk alone (1.4.1, 3.3.2 Labels or Instructions).
- The "**from**" address MUST be both visually and programmatically clear that mail sends as the team address (prevents accidental personal-address sends — a real native-Gmail failure mode).
- **3.3.4 Error Prevention** (legal/financial/data): destructive/irreversible sends (e.g., mass mail-merge) MUST be **reversible, checked, or confirmed**.
- **3.3.7 Redundant Entry** (WCAG 2.2): do not force re-entering info already provided in the same flow.
- **3.3.8 Accessible Authentication** (WCAG 2.2): if any step requires auth (e.g., confidential-mode passcode), do not rely on a cognitive function test without an alternative.
- Send confirmation/blocked-send messages MUST use a live region.

**Results (categorized).**
- *Efficiency*: Fast reply with templates; few keystrokes; draft safety.
- *Trust/Correctness*: Always sends as the team address; sending limits and DLP surfaced pre-send.
- *Accessibility*: Keyboard/SR-operable rich composer (a common failure point done right).
- *Error-resilience*: Reversible/confirmed risky sends; clear DLP messaging.

**Acceptance criteria.**
- `UI-COMP-001` (MUST) "From" shows and sends as the team address; verified by external recipient header.
- `UI-COMP-002` (MUST) Composer + formatting toolbar fully keyboard operable, no trap; labels and error messaging accessible and announced.
- `UI-COMP-003` (MUST) DLP/confidential-mode/limit conditions produce clear, actionable inline messages (not silent failures).
- `UI-COMP-004` (MUST) Mass/mail-merge or other irreversible sends are confirmed/reversible (3.3.4).
- `UI-COMP-005` (SHOULD) Draft autosave prevents loss on navigation/crash.

---

### 5.5 UI-COLLAB — Assignment & Collaboration — **CRITICAL DIFFERENTIATOR**

**Objective.** Make teamwork explicit and conflict-free: assign/reassign ownership, leave internal notes with @mentions, and **detect and prevent collisions** — the capabilities native Gmail lacks (RISK-04).

**Features.** Assign / reassign / claim ("take") / unassign; **internal notes** (private to the team, never sent to the customer) with **@mentions** and notifications; **presence** ("Sam is viewing"); **collision detection** ("Sam is replying" / soft-lock or warning); status transitions (open→pending→resolved); round-robin/auto-assignment entry (where supported); activity/audit timeline.

**Technology / stack.** `[BUILD]` Realtime presence + locking via WebSocket/SSE; an assignment/notes data model app-side; mention resolution against the directory (`SYS-ADM`); notification fan-out (UI-NOTIF). `[BUY-EVAL]` This is the **primary reason to buy** — score collision detection, notes, @mentions, auto-assignment, and audit depth rigorously.

**Technical dependencies.** Realtime channel; user directory for assignee/mention lists (`SYS-ADM`); notification transport (UI-NOTIF); the shared-mailbox model (`SYS-SMB`).

**Interaction & UX flow.** Agent opens an unassigned item → **claims** it (or supervisor assigns) → presence shows them as owner → if a second agent opens it, they see **"Sam owns this / Sam is replying"** and are warned before composing → agents leave **internal notes**, @mention a colleague who gets notified → on completion, status → resolved with an audit entry.

**Accessibility.**
- Assignment controls (assign/claim/reassign) MUST be keyboard-operable named controls; assignee pickers MUST follow the combobox/listbox pattern with type-ahead and announced selection (4.1.2).
- **Collision/presence and assignment changes MUST be announced via `aria-live`** (4.1.3) — e.g., "Assigned to you", "Sam is replying" — so AT users get the same protection sighted users get from badges.
- Internal notes vs. customer-facing replies MUST be **unmistakably distinguished** in text and structure (not color alone) to prevent an internal note being read as/sent as a customer reply (1.4.1, 3.3.4) — a high-severity error class.
- @mention suggestions MUST be an accessible autocomplete (ARIA combobox; arrow/Enter; announced).
- The activity timeline MUST be navigable as a structured list with text timestamps and actor names.

**Results (categorized).**
- *Collision prevention*: Duplicate replies prevented/warned (the core differentiator).
- *Accountability/Trust*: Every assignment and action audited and attributable.
- *Efficiency*: @mention hand-offs; auto-assignment balances load.
- *Accessibility*: AT users receive collision/assignment cues equivalently; internal/external distinction is unambiguous.
- *Error-resilience*: Internal notes can't be confused with customer replies.

**Acceptance criteria.**
- `UI-COLLAB-001` (MUST) Claim/assign/reassign operable by keyboard; changes announced via live region.
- `UI-COLLAB-002` (MUST) Collision detection demonstrably warns a second user **before** a duplicate reply; AT users get the warning via live region. *(Native-only path → recorded accepted gap.)*
- `UI-COLLAB-003` (MUST) Internal notes are visually and programmatically distinct from replies and **cannot** be accidentally sent to the customer.
- `UI-COLLAB-004` (MUST) @mention autocomplete is an accessible combobox; mentioned user is notified (UI-NOTIF).
- `UI-COLLAB-005` (SHOULD) Activity/audit timeline available and accessible.

---

### 5.6 UI-LABEL — Labels / Tags & Filters

**Objective.** Let users categorize conversations (labels/tags) and define filters/rules that organize the queue, accessibly and consistently.

**Features.** Apply/remove labels; create/manage shared labels (ties to `SYS` shared labels); saved filters/views; rule entry (where the tool supports automation).

**Technology / stack.** `[BUILD]` Label CRUD via API/tool; filter builder UI; design-system chips/menus. `[BUY-EVAL]` Assess shared-label support and filter UX.

**Technical dependencies.** Label model (Gmail labels or tool tags); filter/rule engine (`SYS-TRN` routing for server-side rules, or app-side).

**Interaction & UX flow.** User selects conversation(s) → opens label menu → searches/selects labels (multi-select) → applies; saved views appear in nav (UI-IA-001).

**Accessibility.**
- Label chips MUST convey state (applied/removable) in text + control semantics, not color alone (1.4.1); remove buttons MUST be labeled (e.g., "Remove label Billing").
- Label picker MUST be a keyboard-operable multi-select with announced state.
- Color-coded labels MUST also carry their **text name** wherever shown (1.4.1).
- Filter builder fields MUST be labeled with accessible error handling (3.3.1–3.3.3).

**Results (categorized).**
- *Usability*: Consistent categorization; saved views reduce repeat filtering.
- *Accessibility*: Labels never rely on color; pickers fully operable.
- *Efficiency*: Bulk labeling; automation reduces manual sorting.

**Acceptance criteria.**
- `UI-LABEL-001` (MUST) Labels show text names (not color-only); chips and remove actions keyboard-operable and labeled.
- `UI-LABEL-002` (MUST) Label picker is an accessible multi-select with announced selection.
- `UI-LABEL-003` (SHOULD) Saved views/filters persist and are deep-linkable (UI-IA-004).
- `UI-LABEL-004` (MUST, CAP-MBX) The UI exposes the **full folder/label model** of CAP-MBX (§4.14): **system folders** (Inbox/Sent/Drafts/Spam/Trash/Archive), **user-created custom folders incl. nesting** (create/rename/move/delete), and **multi-label tagging with colors** — all keyboard-operable and accessible (ties SYS-MBX-B1–B6).
- `UI-LABEL-005` (MUST, CAP-MBX) The UI exposes the remaining mandatory end-user features of CAP-MBX not already covered by UI-COMP/THREAD/SEARCH/SET — specifically **stars/flags, snooze, scheduled send, undo send, templates, signatures (multiple/per-identity), vacation responder, contacts + global address list, and identity/alias send-as** — each accessible (keyboard/SR) and admin-policy-gated where applicable. *(These map 1:1 to SYS-MBX-C/D/F/G; this requirement ensures the UI surfaces the complete set, not a subset.)*

---

### 5.7 UI-SEARCH — Search & Filtering

**Objective.** Let users find conversations fast across the shared mailbox using query, filters, and operators, with accessible results.

**Features.** Global search box; advanced filters (from/to/label/status/assignee/date); operator support (mirrors Gmail/Vault operators where applicable); result list with highlighting; recent/saved searches.

**Technology / stack.** `[BUILD]` Search via Gmail API query (`from:`, `to:`, `subject:`, `has:attachment`, `before:`/`after:`, `label:`, `deliveredto:`) or tool index; debounced input; virtualized results. `[BUY-EVAL]` Assess search depth/speed and operator support.

**Technical dependencies.** Search index/API (Gmail API or tool); label/assignee data for filters.

**Interaction & UX flow.** User focuses search (keyboard shortcut) → types query / picks filters → results render with terms highlighted → selecting opens the conversation; recent searches assist re-finding.

**Accessibility.**
- Search input MUST be a labeled control; the results region MUST announce result **count** changes via a live region (4.1.3) ("12 results").
- Result highlighting MUST not rely on color alone (1.4.1) — use a non-color cue (e.g., bold + `<mark>`); ensure contrast of highlights (1.4.3/1.4.11).
- Filters/operators MUST be discoverable and keyboard-operable; an accessible "advanced search" form is provided for users who don't know operator syntax (3.3.2).
- Autocomplete/suggestions MUST follow the ARIA combobox pattern.

**Results (categorized).**
- *Efficiency*: Fast find; operators for power users; advanced form for everyone else.
- *Accessibility*: Result counts announced; highlights perceivable without color.
- *Usability*: Recent/saved searches reduce repeat effort.

**Acceptance criteria.**
- `UI-LABEL-006` (MUST, CAP-CAL/CAP-CON) The UI provides the **calendar** surface (day/week/month/agenda views, event create/edit incl. recurrence, invitations/RSVP, free/busy scheduling assistant, resource booking, reminders — ties SYS-CAL-*) and the **contacts/address-book** surface (personal contacts CRUD, organization global address list, groups, autocomplete in compose, import/export — ties SYS-CON-*). Both are fully accessible (keyboard/SR per UI-A11Y) and admin-policy-gated where applicable.
- `UI-SEARCH-001` (MUST) Search input labeled; result count changes announced via live region.
- `UI-SEARCH-002` (MUST) Result highlight uses a non-color cue with sufficient contrast.
- `UI-SEARCH-003` (SHOULD) Advanced-search form available for non-operator users; keyboard-operable.

---

### 5.8 UI-SEC — Security & Sensitivity UI (confidential mode, CSE, DLP)

**Objective.** Surface security/sensitivity states from `SYS-SEC` honestly and clearly so users understand and control them — never surprised by what a control does (UI-PRIN-009).

**Features.** **Confidential mode** controls (expiry, passcode, no-forward) with accurate expectations; **CSE** status indicators (encrypted/decrypted, recipient compatibility warnings); **DLP** warnings/blocks (warn/quarantine/block messaging from `SYS-SEC`); sensitivity/classification labels if used.

**Technology / stack.** `[BUILD]` Render security states from API/tool; modal/inline patterns for warnings. `[BUY-EVAL]` Assess clarity and accuracy of the product's security messaging.

**Technical dependencies.** Confidential-mode, CSE, and DLP behavior from `SYS-SEC` (CAP-SEC).

**Interaction & UX flow.** User toggles confidential mode in composer → UI clearly states **what it does and does not protect** (it is IRM, not E2EE — RISK-09) → on send to an incompatible recipient (e.g., CSE to consumer Gmail), a clear warning appears → DLP block produces an explanatory message with the policy reason and next step.

**Accessibility.**
- Security state MUST be conveyed in **text + icon**, never icon/color alone (1.4.1, 1.1.1).
- Warnings/blocks MUST be announced (4.1.3) and, if modal, follow the **dialog** pattern (focus trap *within* the dialog, `aria-modal`, labelled, focus returns on close) (2.4.3, 4.1.2).
- Passcode entry for confidential mode MUST satisfy **3.3.8 Accessible Authentication** (no cognitive-function-only test without alternative).
- Messaging MUST be plain-language about protection limits (cognitive accessibility; UI-PRIN-009).

**Results (categorized).**
- *Trust/Transparency*: Users understand real protection (no false security from confidential mode).
- *Security*: DLP/CSE states visible; incompatible-recipient errors prevented.
- *Accessibility*: Security cues perceivable by all; dialogs correct.

**Acceptance criteria.**
- `UI-SEC-001` (MUST) Confidential-mode UI states its actual protection scope in plain text (not implying E2EE).
- `UI-SEC-002` (MUST) CSE/DLP warnings are clear, announced, and (if modal) follow the dialog pattern with correct focus management.
- `UI-SEC-003` (MUST) Security states conveyed in text+icon, never color/icon alone.

---

### 5.9 UI-NOTIF — Notifications & Real-Time Updates

**Objective.** Keep users aware of new mail, assignments, @mentions, and collisions in real time, without overwhelming them, accessibly.

**Features.** New-conversation notifications, assignment-to-me alerts, @mention alerts, collision alerts, desktop/push (PWA) notifications, in-app toast/badge, notification preferences.

**Technology / stack.** `[BUILD]` Realtime channel (WebSocket/SSE); Web Notifications/Push API (PWA); toast/badge components; live regions for in-app announcements. `[BUY-EVAL]` Assess notification breadth, controllability, and noise.

**Technical dependencies.** Realtime layer; assignment/mention events (UI-COLLAB); user preferences (UI-SET).

**Interaction & UX flow.** Event occurs → routed per the user's preferences → in-app toast + badge update; if enabled, desktop/push notification → clicking deep-links to the conversation (UI-IA-004).

**Accessibility.**
- In-app status changes (new item, assigned to you, mention) MUST use **`aria-live`** regions with appropriate politeness — **polite** for routine, **assertive** only for time-critical (e.g., collision) (4.1.3). Avoid over-asserting (cognitive load).
- Toasts MUST be **dismissible**, MUST not auto-dismiss so fast that AT users miss them, and MUST meet **2.2.1 Timing Adjustable** if they impose any time limit; a persistent log/notification center SHOULD let users revisit missed alerts.
- Notifications MUST not rely on sound/color alone (1.4.1).
- Users MUST be able to **control/reduce** notifications (UI-SET) — respecting attention and cognitive accessibility.

**Results (categorized).**
- *Efficiency/Awareness*: Timely awareness of new work and hand-offs.
- *Collision prevention*: Real-time collision alerts reinforce UI-COLLAB.
- *Accessibility*: Announcements via live regions; revisitable; controllable.
- *Wellbeing*: Noise is controllable, not forced.

**Acceptance criteria.**
- `UI-NOTIF-001` (MUST) In-app alerts announced via correctly-scoped live regions; collision = assertive, routine = polite.
- `UI-NOTIF-002` (MUST) Toasts dismissible; any timing is adjustable (2.2.1); a notification center retains recent alerts.
- `UI-NOTIF-003` (MUST) Notification preferences let users reduce/route alerts.

---

### 5.10 UI-SET — Settings & Admin Surfaces

**Objective.** Let users configure personal preferences and let admins configure mailbox operation (members, labels, rules, signatures, security toggles surfaced from `SYS-ADM`/`SYS-SEC`).

**Features.** Personal: signature, notification prefs, display density, theme (incl. high-contrast/dark), keyboard-shortcut reference, language. Admin: member/access management, shared labels, auto-assignment rules, business hours/SLA config, security policy surfaces (as permitted).

**Technology / stack.** `[BUILD]` Settings forms on accessible form primitives; role-gated admin sections. `[BUY-EVAL]` Assess settings completeness and role-based access.

**Technical dependencies.** Roles/permissions (`SYS-ADM` delegated admin); security policy (`SYS-SEC`); label/rule models.

**Interaction & UX flow.** User opens settings → tabbed/sectioned navigation → changes save with explicit confirmation; admin sections appear only for permitted roles (least privilege, `SYS-ADM-002`).

**Accessibility.**
- All settings forms MUST have labeled fields, fieldset/legend grouping, accessible errors (3.3.1–3.3.3), and keyboard operability.
- Settings navigation (tabs/sections) MUST follow the **tabs** ARIA pattern or a navigable list with correct roles.
- A **keyboard-shortcut reference** MUST be provided and discoverable (supports UI-PRIN-003).
- Theme options MUST include a path to meet user needs (high contrast, dark) without breaking contrast requirements (1.4.3/1.4.11).

**Results (categorized).**
- *Usability*: Users tailor density, theme, notifications, shortcuts.
- *Operational*: Admins manage members/labels/rules/SLA in one place.
- *Security*: Role-gated admin surfaces (least privilege).
- *Accessibility*: Themes and shortcut reference support diverse needs.

**Acceptance criteria.**
- `UI-SET-001` (MUST) All settings forms accessible (labels, grouping, errors, keyboard).
- `UI-SET-002` (MUST) Admin surfaces role-gated; non-admins cannot see/act on them.
- `UI-SET-003` (SHOULD) High-contrast/dark theme available and contrast-conformant; shortcut reference present.

---

### 5.11 UI-STATE — Empty, Loading, Error & Offline States

**Objective.** Make every non-ideal state a moment of direction, not a dead end (UI-PRIN-006).

**Features.** Skeleton/loading states; empty states (empty queue, no search results, new mailbox); error states (load failure, send failure, permission denied, rate-limit/`SYS-NFR-001` hit); offline/degraded-connection state.

**Technology / stack.** `[BUILD]` Skeletons; error boundaries; offline detection (PWA/service worker) with queued actions where safe. `[BUY-EVAL]` Assess state handling quality.

**Technical dependencies.** API error semantics (`SYS-INT` rate limits, auth errors `SYS-SEC`); realtime connection status.

**Interaction & UX flow.** Loading → skeletons (not spinners-only) → content; empty → guidance + a primary action; error → plain-language cause + recovery action; offline → clear banner + which actions are queued/disabled.

**Accessibility.**
- Loading states MUST expose status to AT (`aria-busy`/live region) so AT users aren't left in silence (4.1.3).
- Error messages MUST be programmatically associated and announced (3.3.1), in the interface's voice, specific about cause and fix (per writing guidance — errors don't apologize, aren't vague).
- Empty/error illustrations MUST be decorative-hidden or `alt`-described appropriately (1.1.1).
- Focus MUST move sensibly on state change (e.g., to an error summary) without disorienting jumps (2.4.3).

**Results (categorized).**
- *Error-resilience*: Users recover from failures with a clear next step.
- *Trust*: System feels reliable and honest under failure.
- *Accessibility*: States announced; no silent dead time for AT users.

**Acceptance criteria.**
- `UI-STATE-001` (MUST) Loading exposes busy status to AT; not spinner-only.
- `UI-STATE-002` (MUST) Errors are specific, actionable, announced, and associated with context.
- `UI-STATE-003` (MUST) Empty states provide a primary action; offline state communicates queued/disabled actions.

---

### 5.12 UI-DELIV — Deliverability & Sender-Reputation Dashboard — **NEW**

**Objective.** Give admins/supervisors a clear, honest view of whether outbound mail is reaching inboxes — surfacing the metrics from `SYS-DEL` (Postmaster Tools v2 Compliance Status, spam rate, authentication, delivery errors) and the actions to take when something is wrong, so deliverability problems are caught before customers stop receiving mail.

**Features.** Compliance-status indicator (pass/fail per Google sender rule); spam-complaint-rate trend with the **0.10% / 0.30%** threshold lines; authentication pass-rate (SPF/DKIM/DMARC); delivery-errors/bounce breakdown; blocklist/DNSBL status; per-stream complaint attribution via `Feedback-ID`; warming-progress view; alerting on threshold breach; "what to do" remediation guidance inline.

**Technology / stack.** `[BUILD]` Ingest GPT data (manual review surface or via available exports/integrations), DMARC-aggregate parsing, blocklist checks; charting components (accessible, see UI-A11Y); alert wiring (UI-NOTIF). `[BUY-EVAL]` Many ESP/deliverability platforms (and the shared-inbox tools) provide this — score their dashboards against these requirements. **Critical:** GPT has **no real-time API for reputation** and reputation scores were **retired (2025)** — the dashboard must present *Compliance Status + Spam Rate + Delivery Errors + DMARC*, with a **24–48h lag disclaimer**, not a fake "reputation score."

**Technical dependencies.** `SYS-DEL` (Postmaster Tools, DMARC reports, suppression/bounce data); `SYS-AUTH` (authentication results); alerting transport (UI-NOTIF).

**Interaction & UX flow.** Admin opens the dashboard → sees Compliance Status (all-green or specific fails) → checks spam-rate trend against threshold lines → drills into a failing stream via `Feedback-ID` → follows inline remediation → sets/acknowledges an alert. The dashboard **states its data lag** and **Gmail-only scope** plainly (add SNDS/Yahoo where in scope).

**Accessibility.**
- Charts MUST have **text/table equivalents** (data conveyed beyond color/shape) and accessible names/summaries (1.1.1, 1.4.1, 1.3.1); threshold breaches conveyed in **text + icon**, not red-only (1.4.1).
- Trend/status updates and threshold-breach alerts announced via `aria-live` (4.1.3).
- Time-series controls (date ranges, stream filters) keyboard-operable with announced state.
- Contrast of chart series and threshold lines meets 1.4.11 (≥3:1); don't rely on hue alone to distinguish series.

**Results (categorized).**
- *Operational/Trust*: Early warning before deliverability collapses; honest data (no fake score).
- *Compliance*: Visibility into Gmail/Yahoo mandate status (avoid 5xx).
- *Accessibility*: Chart data perceivable by all; breaches announced.
- *Efficiency*: Stream-level attribution → faster root-cause.

**Acceptance criteria.**
- `UI-DELIV-001` (MUST) Compliance Status + spam-rate (with threshold lines) + authentication + delivery errors are shown, with a **data-lag and Gmail-only disclaimer**; no fabricated reputation score.
- `UI-DELIV-002` (MUST) Charts have text/table equivalents; breaches conveyed in text+icon and announced via live region.
- `UI-DELIV-003` (MUST) All controls keyboard-operable; contrast-conformant series.
- `UI-DELIV-004` (SHOULD) Threshold-breach alerting wired to UI-NOTIF; inline remediation guidance present.

---

### 5.13 UI-QUAR — Inbound Quarantine & Spam Review — **NEW**

**Objective.** Provide a safe, efficient interface for reviewing **quarantined inbound mail** (`SYS-INB`) — release legitimate mail, deny/keep spam/phishing — with the validation verdict visible and the dangerous-content handling done safely, so reviewers make correct decisions fast and nothing legitimate is lost in the 30-day window.

**Features.** Quarantine queue (sender, subject, reason quarantined, **auth verdict** SPF/DKIM/DMARC, age/expiry countdown to 30-day deletion); message preview in a **safe/sandboxed** view; **Release** and **Deny** actions (single + bulk); reason/disposition logging; filters by quarantine/status/reason; search (Gmail operators); links to deeper investigation (`SYS-INB-009`).

**Technology / stack.** `[BUILD]`/`[BUY-EVAL]` In native Workspace this is the **Admin console "Manage quarantines"** surface — the requirement here is to make whatever review UI is used (native or custom) safe and accessible. Safe rendering: **never execute** untrusted content; treat all quarantined message content/attachments as hostile data (consistent with the instruction-source boundary); attachment handling read-only/sandboxed; VirusTotal/sandbox verdicts surfaced where available.

**Technical dependencies.** `SYS-INB` (quarantine, auth verdicts, sandbox/VirusTotal results); roles (`SYS-WAM` quarantine-admin scope); retention boundary (`SYS-INB-005` — Vault for >30 days).

**Interaction & UX flow.** Reviewer opens the quarantine queue → sees each item's **reason + auth verdict + expiry countdown** → safely previews → **Release** (delivers) or **Deny** (blocks, optional sender rejection notice) → action is logged. Bulk-select for batch decisions. The **30-day auto-delete** is shown prominently per item (data-loss risk if ignored).

**Accessibility.**
- Queue follows an accessible list/grid pattern with full keyboard nav and visible focus (2.1.1, 2.4.7); auth verdict + reason + expiry conveyed in **text** (not color/icon-only) (1.4.1).
- **Release/Deny are destructive/irreversible-class** actions → confirm + (where possible) reversible, and clearly distinguished so Deny is never mistaken for Release (3.3.4); bulk actions announce selection and outcome (4.1.3).
- Expiry countdown conveyed in text (not color urgency alone); approaching-deletion items flagged accessibly.
- Safe message preview preserves reading order, exposes `alt`, and does not trap focus (1.3.2, 2.1.2).

**Results (categorized).**
- *Security*: Correct, safe triage of risky mail; no content execution.
- *Error-resilience*: Legitimate mail not lost (expiry visible; release easy); Deny ≠ Release.
- *Validation*: Auth verdict drives the decision; dispositions logged.
- *Accessibility*: Full keyboard/SR parity for reviewers.

**Acceptance criteria.**
- `UI-QUAR-001` (MUST) Each item shows reason + SPF/DKIM/DMARC verdict + **expiry countdown** in text; preview renders untrusted content safely (no execution).
- `UI-QUAR-002` (MUST) Release/Deny are keyboard-operable, confirmed, unmistakably distinct, and logged; bulk outcomes announced.
- `UI-QUAR-003` (MUST) 30-day auto-delete is surfaced per item; approaching-deletion flagged accessibly (text + icon).
- `UI-QUAR-004` (SHOULD) Sandbox/VirusTotal verdicts and a link to deeper investigation are available.

---

### 5.14 UI-ADM — Admin Module Interface — **NEW**

**Objective.** Provide the admin-facing UI for the control plane (`SYS-WAM`) — whether that is the **native Google Admin console** (the primary tool) or a **custom app-admin module** (build path) for shared-mailbox-specific settings — organized into the WAM sections, role-gated, accessible, and safe for high-impact actions.

**Features.** Section navigation mirroring the WAM sub-modules (Directory/Users, Roles/IAM, Mail policy, Deliverability, Inbound security/quarantine, Security center, Auth/access, Compliance/Vault, DLP, Devices, Reporting, Apps/relay, Billing, and — build path — app settings: members, shared labels, **auto-assignment/round-robin**, **business hours/SLA**, signatures, app audit); role-gated visibility; bulk operations (assign, label, member management); audit/activity views; alert configuration.

**Technology / stack.** `[BUILD]` Custom app-admin UI on accessible form/table primitives, role-gated routes, with safe patterns for irreversible/standing-config actions. `[BUY-EVAL]`/native The Google Admin console provides WAM-1…14; evaluate the shared-inbox tool's admin UI for app-specific WAM-15. **Per the action-safety boundary:** standing-config changes (forwarding/auto-reply rules, sharing/permission changes, integrations/webhooks, recovery contacts) are **explicit-permission-required** actions — the UI must make them deliberate, confirmed, and never auto-applied from untrusted content.

**Technical dependencies.** `SYS-WAM` (roles, sections, security center, reporting); `SYS-ADM` (provisioning); each managed capability's backend.

**Interaction & UX flow.** Admin signs in (least-privilege role) → sees only permitted sections → configures within a section → **high-impact/irreversible changes require explicit confirmation** → actions are audited. Supervisors get the app-admin subset (members, SLA, assignment rules) without full Workspace admin.

**Accessibility.**
- Section navigation follows the tabs/nav ARIA pattern; all settings forms have labels, grouping (fieldset/legend), accessible errors, and keyboard operability (3.3.1–3.3.3, 1.3.1) — consistent with UI-SET.
- Data tables (users, members, audit) use proper table/grid semantics with headers, sortable controls keyboard-operable and state-announced.
- Destructive/irreversible/standing-config actions confirmed and clearly labeled (3.3.4); bulk outcomes announced (4.1.3).
- Role-restricted areas degrade gracefully (clear, accessible "you don't have access" rather than silent absence) where appropriate.

**Results (categorized).**
- *Operational/Governance*: One organized, role-gated admin surface per WAM section.
- *Security*: Least-privilege visibility; irreversible/standing changes deliberate and audited.
- *Accessibility*: Admin work is fully keyboard/SR-operable.
- *Trust*: No accidental high-impact change; clear audit.

**Acceptance criteria.**
- `UI-ADM-001` (MUST) Admin UI presents the WAM sections the role permits; non-permitted sections are not actionable.
- `UI-ADM-002` (MUST) Settings forms and data tables are accessible (labels, grouping, table semantics, keyboard, announced state).
- `UI-ADM-003` (MUST) Irreversible/standing-config actions are confirmed, clearly labeled, audited, and never auto-applied from untrusted content.
- `UI-ADM-004` (CONDITIONAL, build path) App-admin subset (members, shared labels, auto-assignment, SLA/business hours, app audit) implemented and role-gated for supervisors (ties SYS-WAM-007).
- `UI-ADM-005` (MUST, platform) A **genesis / first-run setup flow** exists: on a fresh install with no accounts, the UI guides the **first user to become super-admin** (the root of trust), with phishing-resistant 2SV enrollment, recovery/break-glass setup, and a clear "you are creating the root administrator" framing. Thereafter the UI lets a super-admin **grant** super-admin and create least-privilege delegated roles (ties §2.3 / RISK-32). This flow must be accessible (keyboard/SR), and must not be re-triggerable once a super-admin exists.
- `UI-ADM-006` (CONDITIONAL, multi-tenant F3) Billing/subscription surfaces (organizations, seats, plans) are present, role-gated, and accessible (ties WAM-14).

---

## 6. UI Results Traceability Matrix (feature → mechanism → categorized results)

| UI capability | Mechanism | Results (categorized) | Reqs |
|---|---|---|---|
| Shell/nav | Landmarks, skip-link, keyboard | *Usability/Accessibility*: instant orientation, AT navigation | UI-SHELL-001..004 |
| Queue list | Ownership/status badges + presence + bulk | *Trust*: ownership clarity; *Collision prevention*; *Efficiency*: fast triage; *A11y*: announced status | UI-QUEUE-001..006 |
| Thread view | Heading-based threading, safe HTML | *Usability*: full context; *Security*: sandboxed content; *A11y*: zoom/reflow safe | UI-THREAD-001..004 |
| Composer | Send-as team address, templates, DLP surfacing | *Correctness*: never personal-address; *Efficiency*: fast reply; *A11y*: keyboard RTE; *Error-resilience*: confirmed risky sends | UI-COMP-001..005 |
| Collaboration | Assign + notes + @mention + collision | *Collision prevention*; *Accountability*; *Efficiency*: hand-offs; *A11y*: announced; internal≠external | UI-COLLAB-001..005 |
| Labels/filters | Text+control chips, accessible pickers | *Usability/Efficiency*: categorization; *A11y*: no color-only | UI-LABEL-001..003 |
| Search | Operators + advanced form + live count | *Efficiency*: fast find; *A11y*: announced counts, non-color highlight | UI-SEARCH-001..003 |
| Security UI | Honest confidential/CSE/DLP states | *Trust/Transparency*; *Security*; *A11y*: text+icon, correct dialogs | UI-SEC-001..003 |
| Notifications | Live regions, controllable, revisitable | *Awareness*; *Collision prevention*; *Wellbeing*; *A11y*: scoped politeness | UI-NOTIF-001..003 |
| Settings/admin | Accessible forms, role-gating, themes | *Usability*; *Operational*; *Security*; *A11y*: themes+shortcuts | UI-SET-001..003 |
| States | Skeletons, announced errors, offline | *Error-resilience*; *Trust*; *A11y*: no silent dead time | UI-STATE-001..003 |
| Deliverability dashboard | Compliance/spam-rate/auth surfaced honestly | *Operational/Trust*: early warning, no fake score; *Compliance*: mandate visibility; *A11y*: chart text-equivalents | UI-DELIV-001..004 |
| Quarantine review | Safe preview + auth verdict + Release/Deny | *Security*: safe triage; *Error-resilience*: no lost mail, Deny≠Release; *A11y*: keyboard/SR parity | UI-QUAR-001..004 |
| Admin module UI | WAM sections, role-gated, confirmed actions | *Governance/Operational*: one admin surface; *Security*: least-privilege, audited; *A11y*: accessible forms/tables | UI-ADM-001..004 |

---

## 7. Cross-Cutting UX Requirements

| ID | Requirement |
|---|---|
| UI-XUX-001 (MUST) | **Keyboard shortcut system**: every high-frequency action (reply, assign, resolve, next/prev, search) has a shortcut; shortcuts are discoverable (UI-SET) and conform to **2.1.4 Character Key Shortcuts** (remappable or modifier-based to avoid conflicts with AT). |
| UI-XUX-002 (MUST) | **Consistent action vocabulary** (UI-PRIN-005/010): one verb per action across UI, toasts, and confirmations. |
| UI-XUX-003 (MUST) | **Undo for destructive/irreversible actions** (resolve, archive, bulk) where feasible (supports 3.3.4). |
| UI-XUX-004 (SHOULD) | **Optimistic UI** with rollback on failure; never block the user on round-trips for routine actions. |
| UI-XUX-005 (MUST) | **No reliance on hover-only** affordances; all hover info also available on focus/tap (1.4.13 Content on Hover or Focus). |
| UI-XUX-006 (SHOULD) | **Density/zoom tolerance**: layouts hold at 200%/400% zoom and varied text spacing without clipping. |

---

## 8. Constraints, Risks & Critical Caveats (Frontend)

| ID | Risk | Severity | Mitigation |
|---|---|---|---|
| UI-RISK-01 | **Native-Gmail-only path cannot meet collision detection / assignment analytics** (UI-QUEUE-003, UI-COLLAB-002) | High | Adopt third-party tool or accept + document the gap (links RISK-04 in Doc 1) |
| UI-RISK-02 | **Rich-text editors are frequently inaccessible** (keyboard traps, unlabeled toolbars) | High | Mandate keyboard/SR testing of the composer (UI-COMP-002); choose an audited RTE |
| UI-RISK-03 | **Color-only status** (owner/status/SLA) excludes color-blind and SR users | High | Enforce text+icon for all state (1.4.1) across queue/labels/security |
| UI-RISK-04 | **Internal note sent as customer reply** (catastrophic for support) | High | Unmistakable internal/external distinction + confirm (UI-COLLAB-003) |
| UI-RISK-05 | **Accidental send from personal instead of team address** (native failure mode) | High | Composer "from" clarity + verification (UI-COMP-001) |
| UI-RISK-06 | **Live-region overuse** (assertive everything) overwhelms SR users | Medium | Politeness discipline (UI-NOTIF-001); assertive only for collisions/critical |
| UI-RISK-07 | **Email HTML executing scripts / breaking layout / trapping focus** | High | Sandboxed, sanitized rendering; reading-order preservation (UI-THREAD-002) |
| UI-RISK-08 | **Third-party tool fails accessibility** despite good features | Medium | Run §11 conformance + assistive-tech testing as a **buy gate** ([BUY-EVAL]) |
| UI-RISK-09 | **Confidential mode presented as real security** | Medium | Honest plain-language UI (UI-SEC-001), aligned to Doc 1 RISK-09 |
| UI-RISK-10 | **Performance collapse at high mail volume** | Medium | Virtualization + perf budgets (UI-PERF) |
| UI-RISK-11 | **Mobile parity gaps** for core actions | Medium | Responsive/PWA parity for assign/reply/resolve (§13) |
| UI-RISK-12 | **Deliverability dashboard shows a fake "reputation score"** (retired) or hides data lag → false confidence | Medium | Present Compliance Status + Spam Rate + Delivery Errors + DMARC only; show 24–48h lag + Gmail-only scope (UI-DELIV-001) |
| UI-RISK-13 | **Quarantined message executes hostile content / Deny mistaken for Release / legit mail lost at 30-day expiry** | High | Sandboxed read-only preview; Deny≠Release confirmation; prominent expiry countdown (UI-QUAR-001..003) |
| UI-RISK-14 | **Admin UI auto-applies standing-config/irreversible change** (esp. from untrusted content) | High | Explicit confirmation; never auto-apply from observed content; audit (UI-ADM-003) |
| UI-RISK-15 | **Charts rely on color alone** (deliverability/quarantine) excluding color-blind/SR users | Medium | Text/table equivalents; text+icon for breaches; contrast-conformant series (UI-DELIV-002, UI-A11Y-014) |

---

## 9. Open Questions (resolve at sign-off)

1. **Build, buy, or native-only** (`SYS-SMB-001`)? Determines whether this is a build spec, a buy checklist, or a gap list (§1.3).
2. **Required assistive technologies / formal conformance target** (VPAT? Section 508? EN 301 549?) — does the org have a legal accessibility obligation beyond WCAG 2.2 AA?
3. **Mobile criticality** — responsive web/PWA sufficient, or native app required?
4. **Analytics/SLA depth** needed (drives buy vs build and supervisor surfaces)?
5. **Theming/brand** — is a distinct visual identity required, or is utility-first acceptable? (Design phase follows.)
6. **Offline expectations** — must core actions work offline (PWA queueing)?
7. **Localization/RTL** scope (§14)?

---

## 10. Definition of Done (frontend — functional)

The frontend is functionally **Done** when:
- ✅ All **MUST** acceptance criteria in §5/§7 pass with evidence.
- ✅ Ownership is visible at every level; collision detection demonstrably prevents/warns duplicate replies (or the gap is formally accepted for native-only).
- ✅ Composer always sends as the team address; risky sends are confirmed/reversible.
- ✅ Internal notes cannot be sent as customer replies.
- ✅ Every state (loading/empty/error/offline) gives direction and is announced to AT.
- ✅ **WCAG 2.2 AA conformance verified** (§11) — automated + manual + assistive-tech testing — with zero open AA defects.
- ✅ Keyboard parity confirmed for all core tasks.
- ✅ Performance budgets met (§13).
- ✅ All High risks (§8) mitigated or formally accepted.

---

## 11. Accessibility Specification (UI-A11Y) — **NORMATIVE, WCAG 2.2 AA**

> Accessibility is a release-blocking requirement, not an enhancement. This section is the authoritative accessibility contract. **Target: WCAG 2.2 Level AA (all A and AA success criteria), plus selected AAA where low-cost/high-value.** Conformance MUST be demonstrated by automated testing **and** manual testing **and** assistive-technology testing.

### 11.1 Conformance target & governance
| ID | Requirement |
|---|---|
| UI-A11Y-001 (MUST) | Conform to **WCAG 2.2 Level AA** in full. Each `SYS`/`UI` feature's accessibility block enumerates the criteria it touches; **none may regress**. |
| UI-A11Y-002 (MUST) | Accessibility is verified in **CI** (automated checks, e.g., axe-core) on every build, **and** in a manual audit per release, **and** with real assistive technologies (§11.9). |
| UI-A11Y-003 (SHOULD) | Produce/maintain an **accessibility conformance report (VPAT/ACR)**; for `[BUY-EVAL]`, require the vendor's current ACR as a buy gate. |
| UI-A11Y-004 (SHOULD) | Adopt named **AAA** criteria where cheap and impactful: **2.4.9** (link purpose, link-only), **1.4.6** (enhanced contrast 7:1) for primary body text where feasible, **2.2.6** (timeout warnings), **3.3.9** (accessible authentication, no exception). |

### 11.2 Perceivable (POUR — P)
| ID | Requirement (criterion) |
|---|---|
| UI-A11Y-010 (MUST) | **Text alternatives (1.1.1)**: all meaningful images, icons-as-buttons, avatars, and status icons have accessible names; decorative imagery is hidden from AT. |
| UI-A11Y-011 (MUST) | **Info & relationships (1.3.1)**: structure (lists, tables/grids, headings, form labels, message threading) is programmatically determinable, not visual-only. |
| UI-A11Y-012 (MUST) | **Meaningful sequence (1.3.2)** and **Orientation (1.3.4)**: reading/focus order is logical; no orientation lock. |
| UI-A11Y-013 (MUST) | **Identify input purpose (1.3.5)**: standard fields use appropriate `autocomplete`/input purpose. |
| UI-A11Y-014 (MUST) | **Use of color (1.4.1)**: color is **never** the sole means of conveying ownership, status, SLA, validity, label, presence, or security state. (Cross-references UI-QUEUE-001, UI-LABEL-001, UI-SEC-003, UI-COLLAB-003.) |
| UI-A11Y-015 (MUST) | **Contrast minimum (1.4.3)**: text/images-of-text ≥ **4.5:1** (≥ **3:1** for large text). |
| UI-A11Y-016 (MUST) | **Non-text contrast (1.4.11)**: UI components, focus indicators, and meaningful graphical objects ≥ **3:1** against adjacent colors. |
| UI-A11Y-017 (MUST) | **Reflow (1.4.10)**: usable at **320 CSS px** width / 400% zoom with no loss of content/function and no two-dimensional scrolling (except where intrinsic, e.g., data tables). |
| UI-A11Y-018 (MUST) | **Text spacing (1.4.12)**: no loss of content when users override line-height/letter/word/paragraph spacing. |
| UI-A11Y-019 (MUST) | **Content on hover/focus (1.4.13)**: hover/focus popovers (e.g., presence tooltips) are dismissible, hoverable, and persistent. |
| UI-A11Y-020 (SHOULD) | **Audio/visual**: any notification sound has a non-audio equivalent (ties 1.4.1); no media autoplay with sound. |

### 11.3 Operable (POUR — O)
| ID | Requirement (criterion) |
|---|---|
| UI-A11Y-030 (MUST) | **Keyboard (2.1.1)** and **No keyboard trap (2.1.2)**: every function operable by keyboard; focus can always move away (critical for the composer/RTE — UI-COMP-002). |
| UI-A11Y-031 (MUST) | **Character key shortcuts (2.1.4)**: single-character shortcuts are remappable or require a modifier (ties UI-XUX-001). |
| UI-A11Y-032 (MUST) | **Timing adjustable (2.2.1)**: any time limit (toasts, session, confidential-mode passcode) is adjustable/extendable or essential-only. |
| UI-A11Y-033 (MUST) | **Pause/stop/hide (2.2.2)** and **Reduced motion (respect `prefers-reduced-motion`; 2.3.3 AAA adopted)**: moving/auto-updating content can be paused; non-essential motion is reduced on request. |
| UI-A11Y-034 (MUST) | **Three flashes (2.3.1)**: nothing flashes more than 3×/second. |
| UI-A11Y-035 (MUST) | **Bypass blocks (2.4.1)**: skip-link + landmarks (UI-SHELL-001/003). |
| UI-A11Y-036 (MUST) | **Page titled (2.4.2)**, **Focus order (2.4.3)**, **Link purpose in context (2.4.4)**. |
| UI-A11Y-037 (MUST) | **Multiple ways (2.4.5)**: nav + search both available (satisfied by UI-IA + UI-SEARCH). |
| UI-A11Y-038 (MUST) | **Headings & labels (2.4.6)** and **Focus visible (2.4.7)**: descriptive headings/labels; always-visible focus indicator. |
| UI-A11Y-039 (MUST) | **WCAG 2.2 new — Focus Not Obscured (Minimum) (2.4.11)**: focused element is not entirely hidden by sticky headers/footers/overlays. |
| UI-A11Y-040 (SHOULD) | **WCAG 2.2 new — Focus Appearance (2.4.13, AA)**: focus indicator meets the minimum area/contrast specification. |
| UI-A11Y-041 (MUST) | **Pointer gestures (2.5.1)**, **Pointer cancellation (2.5.2)**, **Label in name (2.5.3)**, **Motion actuation (2.5.4)**: no path-based-only gestures; actions cancelable; visible label is part of the accessible name; no motion-only actuation. |
| UI-A11Y-042 (MUST) | **WCAG 2.2 new — Dragging movements (2.5.7, AA)**: any drag operation (e.g., drag-to-assign, drag-to-label) has a **non-drag alternative** (click/menu). |
| UI-A11Y-043 (MUST) | **WCAG 2.2 new — Target size (Minimum) (2.5.8, AA)**: interactive targets are at least **24×24 CSS px** (or have adequate spacing/equivalent) — critical for dense queue rows and chip controls. |

### 11.4 Understandable (POUR — U)
| ID | Requirement (criterion) |
|---|---|
| UI-A11Y-050 (MUST) | **Language of page (3.1.1)** and **of parts (3.1.2)**: `lang` set; language changes marked (ties §14). |
| UI-A11Y-051 (MUST) | **On focus (3.2.1)** / **On input (3.2.2)**: no unexpected context change on focus or input. |
| UI-A11Y-052 (MUST) | **Consistent navigation (3.2.3)** / **Consistent identification (3.2.4)**: nav and component identity consistent (ties UI-PRIN-010). |
| UI-A11Y-053 (MUST) | **WCAG 2.2 new — Consistent Help (3.2.6, A)**: help/contact/shortcut access appears in a consistent location across views. |
| UI-A11Y-054 (MUST) | **Error identification (3.3.1)**, **Labels/instructions (3.3.2)**, **Error suggestion (3.3.3)**: errors named, described, and corrected guidance given; fields labeled. |
| UI-A11Y-055 (MUST) | **Error prevention (legal/financial/data) (3.3.4)**: irreversible actions (mass send, resolve, delete) are reversible/checked/confirmed (ties UI-COMP-004, UI-XUX-003). |
| UI-A11Y-056 (MUST) | **WCAG 2.2 new — Redundant Entry (3.3.7, A)**: don't force re-entering data already given in the same process. |
| UI-A11Y-057 (MUST) | **WCAG 2.2 new — Accessible Authentication (Minimum) (3.3.8, AA)**: no cognitive-function-only test (e.g., transcription puzzle) without an alternative — applies to confidential-mode passcodes and any auth step (ties UI-COMP, UI-SEC). |

### 11.5 Robust (POUR — R)
| ID | Requirement (criterion) |
|---|---|
| UI-A11Y-060 (MUST) | **Parsing/Name-Role-Value (4.1.2)**: all custom widgets (combobox, listbox, grid, tabs, dialog, disclosure, toolbar, menu) expose correct role, name, state, and value, and follow the **ARIA Authoring Practices** pattern for that widget. |
| UI-A11Y-061 (MUST) | **Status messages (4.1.3)**: non-focus-stealing updates (new mail, assignment, collision, result counts, send confirmation, busy/loading, errors) are announced via appropriately-scoped `aria-live` (ties UI-QUEUE-003, UI-COLLAB-002, UI-NOTIF-001, UI-SEARCH-001, UI-STATE-001). |

### 11.6 Keyboard interaction model (normative)
| ID | Requirement |
|---|---|
| UI-A11Y-070 (MUST) | A documented, consistent keyboard model: **Tab/Shift+Tab** between regions/controls; **Arrow keys** within composite widgets (queue list, toolbars, menus); **Enter/Space** to activate; **Esc** to dismiss dialogs/menus and restore focus. |
| UI-A11Y-071 (MUST) | **Focus management on view/route change**: focus moves to a sensible target (e.g., main heading or first item), never lost to `<body>`. |
| UI-A11Y-072 (MUST) | **Dialog focus**: focus trapped within open modal dialogs, returned to the trigger on close (ties UI-SEC-002). |
| UI-A11Y-073 (MUST) | **Roving tabindex** (or equivalent) for the queue list and toolbars so they present a single tab stop with arrow navigation. |

### 11.7 Cognitive & low-vision support
| ID | Requirement |
|---|---|
| UI-A11Y-080 (SHOULD) | Plain-language UI copy (UI-PRIN-005); avoid jargon; consistent terminology; clear error recovery. |
| UI-A11Y-081 (SHOULD) | User-controllable **density** and **theme** (incl. dark/high-contrast) (UI-SET-003) without breaking contrast (UI-A11Y-015/016). |
| UI-A11Y-082 (SHOULD) | Notification noise is controllable (UI-NOTIF-003) to reduce cognitive load. |
| UI-A11Y-083 (SHOULD) | Generous, adjustable timeouts; warn before session expiry (2.2.6 adopted). |

### 11.8 Forms & input accessibility (consolidated)
| ID | Requirement |
|---|---|
| UI-A11Y-090 (MUST) | Every input has a persistent, programmatically-associated **label** (placeholder is not a label). |
| UI-A11Y-091 (MUST) | Required state and constraints are in **text**; errors associated via `aria-describedby` and announced (ties UI-COMP-002). |
| UI-A11Y-092 (MUST) | Grouped controls use **fieldset/legend** (or ARIA group + name). |
| UI-A11Y-093 (MUST) | Autocomplete widgets (assignee picker, @mention, search) implement the **ARIA combobox** pattern correctly. |

### 11.9 Testing & verification (how conformance is proven)
| ID | Requirement |
|---|---|
| UI-A11Y-100 (MUST) | **Automated** checks (e.g., axe-core/Lighthouse) gate CI; zero critical/serious violations to merge. |
| UI-A11Y-101 (MUST) | **Manual keyboard-only** pass of every core task per release (no mouse). |
| UI-A11Y-102 (MUST) | **Screen-reader** testing across at least one Windows (NVDA or JAWS) and one Apple (VoiceOver) combination, plus mobile (TalkBack/VoiceOver) for responsive scope. |
| UI-A11Y-103 (MUST) | **Zoom/reflow** (400%/320 px) and **text-spacing override** testing. |
| UI-A11Y-104 (SHOULD) | Testing with users with disabilities before major releases. |
| UI-A11Y-105 (MUST) | Accessibility defects are tracked with severity; **AA defects block release** (ties §10). |

### 11.10 Accessibility results (categorized)
- *Equity*: Keyboard, screen-reader, low-vision, motor, and cognitive users perform every core task with equivalent effectiveness.
- *Collision safety for all*: AT users receive presence/collision/assignment cues via live regions, getting the same protection as sighted users (ties the product's core value to accessibility).
- *Legal/compliance*: WCAG 2.2 AA conformance supports accessibility-law obligations; ACR/VPAT available.
- *Quality*: Accessibility discipline (semantics, focus, states) improves robustness and usability for everyone.

---

## 12. Design System & Component Requirements (UI-DS)

**Objective.** A consistent, accessible component library is the substrate that makes every §5 requirement achievable and repeatable.

| ID | Requirement |
|---|---|
| UI-DS-001 (MUST) | **Design tokens**: color, type scale, spacing, radius, elevation, and motion defined as tokens. Color tokens MUST encode **contrast-verified** foreground/background pairs (UI-A11Y-015/016) and support light/dark/high-contrast themes. |
| UI-DS-002 (MUST) | **Typography**: a deliberate display/body/utility pairing with a clear, restrained scale (per the design guidance — type carries personality but stays legible); body text MUST remain readable at AA contrast and tolerate text-spacing overrides. |
| UI-DS-003 (MUST) | **Accessible component primitives**: button, link, input, select, checkbox/radio, **combobox**, **listbox**, **grid/table**, **tabs**, **dialog**, **disclosure**, **toolbar**, **menu**, **toast/live-region**, **chip/tag**, **avatar/presence**, **tooltip/popover** — each implementing its ARIA pattern, full keyboard support, visible focus, and all interaction states (default/hover/focus/active/disabled/error/loading). |
| UI-DS-004 (MUST) | **Focus indicator** is a token-level, always-visible, contrast-conformant style (UI-A11Y-038/039/040). |
| UI-DS-005 (MUST) | **Status/semantic styles** (owner, open/pending/resolved, SLA, security) pair color **with** text/icon by design (enforces UI-A11Y-014 at the system level). |
| UI-DS-006 (SHOULD) | **Motion tokens** respect `prefers-reduced-motion`; motion is purposeful (state change, focus) per UI-PRIN-008. |
| UI-DS-007 (MUST) | **Target sizing**: interactive components meet **24×24 px** minimum (UI-A11Y-043); dense variants preserve adequate spacing. |
| UI-DS-008 (SHOULD) | Components documented with usage, do/don't, and accessibility notes so the system is used consistently (UI-PRIN-010). |

**Results (categorized).** *Consistency/Learnability*: one vocabulary of components; *Accessibility*: a11y baked into primitives (not re-derived per screen); *Velocity*: faster, safer builds; *Quality*: uniform states and focus.

---

## 13. Responsive, Cross-Platform & Performance (UI-RWD / UI-PERF)

### 13.1 Responsive & cross-platform
| ID | Requirement |
|---|---|
| UI-RWD-001 (MUST) | Core tasks (read, **reply**, **assign**, **resolve**, search) MUST be fully usable on mobile viewports; the three-pane layout collapses to a navigable single-column flow with clear back/forward. |
| UI-RWD-002 (MUST) | Layout reflows to **320 px** without loss (ties UI-A11Y-017); touch targets meet 24 px (UI-A11Y-043). |
| UI-RWD-003 (SHOULD) | A **PWA** provides installability, offline shell, and push notifications (UI-NOTIF) where pursued; queued actions are clearly indicated (UI-STATE). |
| UI-RWD-004 (SHOULD) | Behavior verified across current Chrome, Safari, Firefox, Edge (desktop + mobile). |

### 13.2 Performance budgets
| ID | Requirement |
|---|---|
| UI-PERF-001 (MUST) | The queue list MUST be **virtualized** to stay responsive at large message volumes (ties UI-QUEUE-005). |
| UI-PERF-002 (SHOULD) | Initial interactive load within a defined budget (target **TTI < 3 s** on mid-range hardware/typical network `[VERIFY target]`); core interactions feel instant (optimistic UI, UI-XUX-004). |
| UI-PERF-003 (SHOULD) | Real-time updates (presence/collision) propagate within ~1–2 s to be useful for collision prevention. |
| UI-PERF-004 (SHOULD) | Respect data/CPU constraints: lazy-load attachments/previews; avoid blocking the main thread on render. |

**Results (categorized).** *Efficiency*: fast triage on any device; *Collision prevention*: timely realtime; *Reach*: mobile/occasional users handled; *Reliability*: stable under volume.

---

## 14. Internationalization & Localization (UI-I18N)

| ID | Requirement |
|---|---|
| UI-I18N-001 (SHOULD) | UI strings externalized for localization; no concatenated sentences that break translation. |
| UI-I18N-002 (SHOULD) | **RTL** layout support (mirrored layout, logical CSS properties) if RTL languages are in scope. |
| UI-I18N-003 (MUST) | `lang` attributes set correctly (ties UI-A11Y-050); date/time/number formats localized. |
| UI-I18N-004 (SHOULD) | Layouts tolerate **text expansion** (e.g., +30–40%) without clipping (ties text-spacing robustness). |

**Results (categorized).** *Reach*: usable across languages/locales; *Accessibility*: correct language exposure for AT; *Robustness*: layouts survive translation.

---

## 15. Definition of Done (frontend — overall) & Sign-off

The frontend is **Done** when §10 (functional DoD) **and** the following hold:
- ✅ **WCAG 2.2 AA fully verified** via automated + manual + assistive-tech testing (§11.9); **zero open AA defects**.
- ✅ Design system primitives are accessible and themable; status styles enforce text+color (UI-DS-005).
- ✅ Responsive parity for core actions; performance budgets met.
- ✅ i18n requirements met for in-scope locales.
- ✅ For `[BUY-EVAL]`: the chosen product has been scored against every applicable requirement here, including a current ACR/VPAT, with gaps explicitly accepted or remediated.
- ✅ For native-only: the unmet requirements (collision detection, assignment analytics, SLA, etc.) are documented as **accepted gaps**, cross-referenced to Doc 1 RISK-04.

**Sign-off requires**: Product owner, UX/UI lead, **Accessibility specialist** (separate sign-off on §11), Frontend lead, and QA. No requirement is baselined until reviewed; changes follow change control.

---

## 16. Source & Standards Notes

- **Accessibility** requirements are derived from **WCAG 2.2 (W3C Recommendation)** Levels A/AA, including the criteria new in 2.2 (2.4.11 Focus Not Obscured, 2.4.13 Focus Appearance, 2.5.7 Dragging Movements, 2.5.8 Target Size (Minimum), 3.2.6 Consistent Help, 3.3.7 Redundant Entry, 3.3.8 Accessible Authentication), and the **ARIA Authoring Practices** for widget patterns. Conformance specifics MUST be validated against the current W3C text at build time.
- **Backend behaviors and limits** referenced via `SYS-*` IDs are specified, with sources, in **Document 1**. Sending limits (`SYS-NFR-001`), confidential-mode mechanics, CSE/DLP behavior, and the shared-mailbox architecture options all originate there.
- **Build vs. buy** product capabilities (collision detection, notes, analytics) reflect the third-party shared-inbox landscape (Hiver/Front/Help Scout/Gmelius) summarized in Document 1; specific feature/pricing claims are time-sensitive and must be re-verified.
- All performance and rollout targets marked `[VERIFY]` are placeholders to be set/confirmed during the design and implementation phase.

---

*End of Document 2 (Frontend UI/UX & Accessibility Requirements). See Document 1 for the System & Backend Requirements that this layer consumes.*
