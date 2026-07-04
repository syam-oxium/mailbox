# Chat Attachments — WhatsApp-Style Attach Menu & Voice Notes — Implementation Plan

**Status:** Proposed
**Scope:** A WhatsApp-style attach menu (paperclip/plus) in the chat composer + a first-class **voice-note recorder**, plus rich rendering of image / audio / file / calendar-event attachments.
**Extends:** [`chat-composer-rich-content-plan.md`](./chat-composer-rich-content-plan.md) — that plan already designs **document/file attachments** (its Feature 4 → Phase 4c: the `api/chats/attachments` upload + `[messageId]/[attachmentId]` serve route, `canSee`-gating, the `Attachment.kind` union). **This plan does NOT re-specify that path — it reuses it verbatim and adds the WhatsApp menu shell, the voice-note recorder, and per-kind rendering on top.** Cross-references below point at that document's decisions (D1–D7, Feature 4/5/8) rather than duplicating them.
**Constraint (project-wide):** No paid third-party services. Free / browser-native / self-hostable OSS only. The voice recorder uses only the browser `MediaRecorder`/`AudioContext` APIs — no cloud transcription, no paid media SDK.

---

## 1. Executive summary

The chat composer today is a themed prompt-box (`app/mail/chats/thread/composer.tsx`) with an "Aa" formatting toggle and a single morphing send button. This plan turns the leading control cluster into a **WhatsApp-style attach menu** opened from a paperclip/plus button, and adds a **voice-note recorder** — the two things WhatsApp's composer has that ours does not.

**We build on already-decided infrastructure, not new infrastructure.** The rich-content plan already establishes: `ChatMessage.attachments?: Attachment[]` (with `storageKey`), the `Attachment.kind` discriminated union (`file`/`snippet`/`canvas`), the shared `AttachmentBlobStore` (`platform.blobs`), the `/api/chats/attachments` upload action, and the `canSee`-gated `/api/chats/attachments/[messageId]/[attachmentId]` serve route cloned from mail. This plan **consumes** all of that and adds three genuinely new things: (a) the **menu shell**, (b) the **voice-note recorder + playback bubble**, and (c) **per-kind render components** (image grid + lightbox, inline audio player, file card, calendar-event card reusing the existing `EventInviteCard`).

- **Menu entries** (opened from a paperclip/plus in the composer): **Document / File**, **Photos & Images**, **Camera**, **Audio file**, **Voice note (record)**, **Calendar event**. Optional later: **Location**, **Contact**, **Poll** (§8).
- **Voice note** = `MediaRecorder` → an `audio/webm;codecs=opus` (Chrome/Firefox) or `audio/mp4` (Safari) blob, with a live waveform + duration while recording, cancel/send controls, and a playback bubble (play button + scrubber + duration) in the message row. SSR-safe (all APIs touched only in effects/handlers), zero paid APIs.
- **Reused infra (NOT rebuilt):** `platform.blobs` (`AttachmentBlobStore`), the `/api/chats/attachments` upload action + `[messageId]/[attachmentId]` serve route (rich-content plan Feature 4 / D4), the `Attachment` type + `kind` union (rich-content D1/Feature 5/8), `sanitizeEmailHtml` (rich-content D2/D5), `canSee` (rich-content D7), the existing `/api/images` inline-image path, `serializeICalendar` + `EventInviteCard` (mail calendar), the `create-channel-modal.tsx` / `thread-panel.tsx` UI templates, and the `getActor()` + `platform.owner` + `revalidateChats()` action conventions.
- **New infra:** the voice recorder (browser-only, no server component beyond the shared upload), the audio `contentType` allowlist entries on the shared upload route, an `AudioAttachment` variant on the `kind` union, and the calendar-event `.ics` build path in the composer. **No new container, no new blob store, no new WS.**

---

## 2. Cross-cutting decisions (read first)

These extend — and never contradict — the rich-content plan's D1–D7. Each references its parent decision.

### A1 — The attach menu is a pure UI shell over existing upload paths (extends rich-content D4)
The WhatsApp menu is presentation only. Every entry ultimately produces one or more `File` objects (or a synthesized `.ics`/`Blob`) that flow through the **already-planned** `/api/chats/attachments` upload → `Attachment{ storageKey, ... }` → `ChatMessage.attachments` path (rich-content Feature 4). The menu adds **no new server route** except the audio-type allowlist widening on the shared upload route (A4). "Photos & Images", "Camera", "Audio file", "Document/File", "Voice note" differ only in *how the client obtains the bytes* (file picker `accept` filter, `capture` attribute, or `MediaRecorder`), never in the storage path.

### A2 — `Attachment.kind` gains an `audio` variant (extends rich-content D1 / Feature 5 / Feature 8)
The rich-content plan defines `AttachmentKind = 'file' | 'snippet' | 'canvas'` and the discriminated `Attachment` union. This plan adds **one variant** and reuses the rest:

```ts
// services/chat/src/domain/conversation.ts — additive, back-compat (same rule as rich-content D1)
export type AttachmentKind = 'file' | 'image' | 'audio' | 'voice' | 'snippet' | 'canvas' | 'event';
export interface Attachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  storageKey?: string;        // already optional per rich-content Feature 5
  width?: number; height?: number;
  // NEW for this plan (all optional; a legacy/file attachment leaves these undefined):
  kind?: AttachmentKind;      // undefined => 'file' (rich-content normalizer rule)
  durationMs?: number;        // audio / voice: playback length, computed client-side pre-upload
  waveform?: number[];        // voice: 0..1 peak samples for the static bar render (short array, ~40–64)
}
```
> **Back-compat (rich-content D1 / §7):** `kind === undefined → 'file'` is set in `normalizeMessage`'s attachment mapping — every legacy row loads unchanged, no migration. `image`/`audio`/`voice`/`event` are **presentational refinements** of a stored file: even a client that doesn't know a variant renders it as a generic file card. `event` is the calendar-`.ics` variant (A5). Deriving `image` vs `file` can also be inferred from `contentType.startsWith('image/')` on render, so `kind` is a hint, not a hard requirement — but we set it explicitly so rendering never sniffs.

### A3 — Voice notes are audio attachments, not a new message type (extends A2)
A voice note is an `Attachment{ kind:'voice', contentType:'audio/webm'|'audio/mp4', durationMs, waveform }` on an otherwise-empty-bodied `ChatMessage`. It flows through the **exact same** upload + `attachments[]` path as every other attachment. No new domain type, no new service method — it reuses the rich-content plan's "empty body allowed iff attachments exist" tweak (its Feature 5). The only voice-specific data (`durationMs`, `waveform`) rides on the `Attachment`.

### A4 — Serve/upload security is inherited verbatim (extends rich-content D2/D4/D7)
Uploads go through the rich-content `/api/chats/attachments` action; serving goes through its `canSee`-gated `[messageId]/[attachmentId]` route (404 on authz failure, `X-Content-Type-Options: nosniff`, restrictive CSP, `Cross-Origin-Resource-Policy: same-origin`, `decideServing` inline/attachment logic). **This plan only widens the upload allowlist** to include audio (`audio/webm`, `audio/ogg`, `audio/mpeg`, `audio/mp4`, `audio/wav`) and the calendar type (`text/calendar`) with per-type size caps (A6). Audio is **inline-safe** (it is not script-executable), so `decideServing` may serve `audio/*` inline; `text/calendar` is `text/*` → forced `attachment` by the existing `decideServing`, which is correct (the client fetches + parses it, never navigates to it). No new security model.

### A5 — A calendar-event attachment is a stored `.ics`, rendered by the existing `EventInviteCard`
"Calendar event" in the menu opens a small event-compose form, builds an iCalendar `REQUEST` via the mail side's **existing `serializeICalendar`** (`@email-platform/calendar`), uploads it as an `Attachment{ kind:'event', contentType:'text/calendar', filename:'invite.ics' }`, and `message-row.tsx` renders it with the **existing `EventInviteCard`** (`apps/webmail/components/event-invite-card.tsx`) — the same card mail uses for `text/calendar` parts. The card's RSVP path already writes to the signed-in user's calendar and emails the organizer; a chat-scoped variant reuses `CalendarInviteVM` built server-side from the stored `.ics`. **No new calendar code — reuse `serializeICalendar` + `EventInviteCard`.**

### A6 — Type/size limits are explicit and per-kind (extends rich-content D4, mail's `MAX_ATTACHMENT_BYTES = 25 MB`)
A single `CHAT_UPLOAD_LIMITS` table on the upload route:
| Category | Allowed content-types | Max bytes |
|---|---|---|
| Image | `image/png`, `image/jpeg`, `image/gif`, `image/webp` (SVG excluded — script risk) | 10 MB |
| Audio file | `audio/mpeg`, `audio/mp4`, `audio/ogg`, `audio/wav`, `audio/webm` | 25 MB |
| Voice note | `audio/webm`, `audio/mp4`, `audio/ogg` | 16 MB (soft-capped by max record duration, A-recorder) |
| Document | pdf, common office, `text/plain`, `application/zip` (rich-content Feature 4 list) | 25 MB |
| Calendar | `text/calendar` | 256 KB |

Cap the **count** per message (e.g. ≤ 10). Reject unknown types with 415, oversized with 413, empty with 400 — the exact posture of the existing `/api/images` route.

### A7 — Everything SSR-safe and browser-native
`MediaRecorder`, `navigator.mediaDevices.getUserMedia`, `AudioContext`, `URL.createObjectURL`, and `capture`/file inputs are **only** touched inside event handlers / `useEffect` in `'use client'` components — never at module scope, never during render — so the components import safely on the server. Feature-detect (`typeof MediaRecorder !== 'undefined'`, `navigator.mediaDevices?.getUserMedia`) and degrade: if unavailable, the "Voice note" entry is hidden/disabled with a tooltip, and Camera falls back to the file picker.

---

## 3. Feature designs

### Feature A — WhatsApp-style attach menu

**What it is.** A paperclip/plus `Button` in the composer's leading control cluster (left of the "Aa" toggle) opens a popover/menu (WhatsApp's grid of tinted circular icons; we render it as a themed `DropdownMenu` or a small popover grid). Entries:

| Entry | Icon | Client mechanism | Result attachment(s) |
|---|---|---|---|
| **Document / File** | `Paperclip`/`File` | `<input type="file" accept="<doc types>" multiple>` | `kind:'file'` (rich-content Feature 4) |
| **Photos & Images** | `Image` | `<input type="file" accept="image/*" multiple>` | `kind:'image'` |
| **Camera** | `Camera` | `<input type="file" accept="image/*" capture="environment">` (mobile: opens camera; desktop: falls back to picker) | `kind:'image'` |
| **Audio file** | `Music`/`FileAudio` | `<input type="file" accept="audio/*">` | `kind:'audio'` |
| **Voice note** | `Mic` | opens the **recorder** (Feature B), not a picker | `kind:'voice'` |
| **Calendar event** | `CalendarPlus` | opens the event-compose modal (A5) | `kind:'event'` (`text/calendar`) |

**Optional later (documented, not built — §8):** Location, Contact, Poll.

**Data path.** Each entry (except Voice note & Calendar event, which have their own capture UI) sets a hidden `<input type="file">`'s `accept`/`capture` and clicks it; on `change`, the selected `File[]` are handed to the shared **`useAttachmentUploads` hook** (Feature D) which POSTs each to `/api/chats/attachments`, tracks per-file progress/error, and collects returned `Attachment`s into composer draft state. Drag-drop onto the composer surface routes to the same hook (rich-content Feature 4 already calls for this). On submit, the draft `Attachment[]` ride alongside the (possibly empty) body via `sendChatMessage(conversationId, body, { attachments })`.

**Files.**
- **New `thread/attach-menu.tsx`** — the popover/grid; receives callbacks `onPickFiles(accept, opts)`, `onRecordVoice()`, `onComposeEvent()`. Pure presentation.
- **Modify `composer.tsx`** — add the paperclip/plus trigger + the menu; host the hidden file input(s); host the draft-attachment chips row (thumbnail/file-chip previews with a remove "×") above the textarea; thread `attachments` into the existing `submit()`.

**Free OSS:** none new (icons from the already-used `lucide-react`).

**Roadmap slot:** **Phase A** — the shell; depends on rich-content Phase 4c (upload + serve route + `Attachment` union) being in place.

---

### Feature B — Voice-note recorder (the marquee new capability)

**Recorder UX (WhatsApp-parity).** Tapping "Voice note" (or a press-and-hold mic — see below) transforms the composer row into a **recording strip**: a pulsing red dot, a **live waveform** (or a moving amplitude bar), an elapsed **timer** (`0:00`), a **cancel** (trash) control, and a **send** control. Releasing/tapping send stops the recorder, finalizes the blob, and uploads it as a `kind:'voice'` attachment on an empty-body message (auto-send, WhatsApp-style) — or drops it into the draft-chips row for an explicit send, configurable; default = auto-send on the send tap.

**Capture pipeline (browser-native, no paid APIs).**
1. `stream = await navigator.mediaDevices.getUserMedia({ audio: true })` (in the click handler — user gesture; prompts mic permission). Handle denial with an inline error and abort.
2. Pick a supported mime by probing `MediaRecorder.isTypeSupported`: prefer `'audio/webm;codecs=opus'` (Chrome/Firefox), fall back to `'audio/mp4'` (Safari), then `'audio/ogg;codecs=opus'`. Store the chosen bare type as the attachment `contentType`.
3. `const rec = new MediaRecorder(stream, { mimeType });` accumulate `dataavailable` chunks into an array; on `stop`, `new Blob(chunks, { type })`.
4. **Live waveform:** create an `AudioContext` + `AnalyserNode` from the same stream; in a `requestAnimationFrame` loop read `getByteTimeDomainData`, compute a peak, push to a rolling array for the animated bar. **On stop**, downsample the accumulated peaks to a fixed `waveform: number[]` (~40–64 samples, 0..1) stored on the `Attachment` so the playback bubble renders a static bar without re-decoding.
5. **Duration:** track elapsed time via the RAF loop / a start timestamp → `durationMs` on the `Attachment` (more reliable than reading the webm duration header, which Chrome often omits).
6. **Cleanup (critical):** on send **and** on cancel, `rec.stop()`, `stream.getTracks().forEach(t => t.stop())` (releases the mic indicator), `audioContext.close()`, cancel the RAF, and `URL.revokeObjectURL` any preview URL. Do all teardown in a single `endRecording()` helper + a `useEffect` cleanup so unmount mid-record never leaks the mic.

**Limits & guards.**
- **Max duration** (e.g. 5 min) auto-stops the recorder (bounds blob size under the A6 voice cap).
- **Min duration** (e.g. ~300 ms) — a too-short tap is discarded with a hint ("Hold to record").
- Cancel discards the blob and uploads nothing.
- Feature-detect `MediaRecorder` + `getUserMedia`; hide/disable the entry when unavailable (A7).

**Upload & send.** The finalized `Blob` is wrapped as a `File` (`new File([blob], 'voice-note.webm', { type })`) and POSTed via the same `useAttachmentUploads` hook / `/api/chats/attachments` route (audio allowlisted, A4/A6). The returned `Attachment` is enriched client-side with `{ kind:'voice', durationMs, waveform }` before it's attached and the message is sent.

**Playback bubble (in `message-row.tsx`).** A `kind:'voice'` (and generically `kind:'audio'`) attachment renders a compact bubble: a **play/pause** button, the **static waveform** (from `Attachment.waveform`, or a flat bar for plain audio files), a **scrubber**/progress fill, and the **duration** (`durationMs` → `m:ss`). Backed by a single hidden `<audio>` element whose `src` is the serve URL (`/api/chats/attachments/[messageId]/[attachmentId]`), driven by `play()/pause()` + `timeupdate` for the scrubber; clicking the waveform seeks (`audio.currentTime`). All audio APIs are touched only in handlers/effects (A7).

**Files.**
- **New `thread/use-voice-recorder.ts`** — the recorder hook: `{ status, elapsedMs, liveWaveform, start, cancel, stop }` returning a finalized `{ blob, contentType, durationMs, waveform }`. Owns all `MediaRecorder`/`AudioContext`/stream lifecycle + teardown.
- **New `thread/voice-recorder-bar.tsx`** — the in-composer recording strip (red dot, live bar, timer, cancel, send).
- **New `thread/voice-player.tsx`** (also used for `kind:'audio'`) — the playback bubble (play/pause, static waveform, scrubber, duration).
- **New `thread/waveform.tsx`** — a small presentational SVG/canvas bar-renderer shared by the live bar and the static player.
- **Modify `composer.tsx`** — mount `voice-recorder-bar` in place of the textarea row while recording.
- **Modify `message-row.tsx`** — render `voice-player` for `kind:'voice'|'audio'`.

**Free OSS:** none — `MediaRecorder`, Web Audio `AnalyserNode`, and `<audio>` are all browser-native. (No `wavesurfer.js` needed; a ~50-line SVG bar renderer suffices and avoids a dependency. Note `wavesurfer.js` (BSD) as an optional upgrade if we later want click-decoded waveforms for arbitrary audio files.)

**Roadmap slot:** **Phase B** — depends on Phase A (menu entry) + rich-content 4c (upload/serve). The single largest new surface in this plan.

---

### Feature C — Per-kind attachment rendering

All rendered by `message-row.tsx` below the body (rich-content Feature 4 already establishes "render attachments below the body when `attachments.length > 0`"); this plan splits that render on `attachment.kind`.

**C1 — Images (`kind:'image'`).**
- **Thumbnail grid:** 1–N image attachments render as a responsive grid of rounded thumbnails (1 → single large, 2–4 → 2-col, >4 → grid with a "+N" overlay on the last). Each `<img>` `src` = the serve URL; use stored `width/height` to reserve aspect ratio and avoid layout shift.
- **Lightbox:** clicking a thumbnail opens a modal overlay (reuse the app's dialog/overlay primitives) showing the full image with prev/next across the message's images, a download button (`?download=1`), and Esc/backdrop close.
- **Files:** new `thread/image-grid.tsx` + `thread/image-lightbox.tsx`.

**C2 — Audio (`kind:'audio'`).** Rendered by `voice-player.tsx` (Feature B) with a flat/placeholder waveform (no per-file peaks) — inline play/pause + scrubber + duration. Filename + size shown as a caption for a full audio file (vs a bare bubble for a voice note).

**C3 — Generic files (`kind:'file'`).** The **file card** from rich-content Feature 4 (`thread/attachment-card.tsx`): a content-type icon, `filename`, human-readable size, and a download link (`.../[attachmentId]?download=1`). This plan **reuses that component as-is** — it is not re-specified here.

**C4 — Calendar event (`kind:'event'`).** `message-row.tsx` detects `kind:'event'` (or `contentType === 'text/calendar'`) and renders the **existing `EventInviteCard`** (A5). The server builds a `CalendarInviteVM` from the stored `.ics` (parse via the calendar package's existing iCal reader) and passes it down in the message view model, exactly as mail does for `text/calendar` parts. RSVP reuses the existing invite-response action.

**Files.** New `thread/image-grid.tsx`, `thread/image-lightbox.tsx`; reuse `voice-player.tsx` (C2), `attachment-card.tsx` (C3, rich-content), `EventInviteCard` (C4). Modify `message-row.tsx` to switch on `kind`; extend the message view model (server) to carry image dims + the parsed invite VM.

**Free OSS:** none new.

**Roadmap slot:** **Phase C** — image grid/lightbox depend on Phase A; audio player ships with Phase B; event card depends on Phase A + the calendar-compose modal (Feature E).

---

### Feature D — The data path (composer → store → render)

This is the spine tying A–C together; it reuses the rich-content Feature 4 path end-to-end.

1. **Collect `File` objects** in the composer: file-picker entries, drag-drop, camera capture, the recorder's finalized `Blob`-as-`File`, and the synthesized `.ics` `File` (Feature E).
2. **Upload** each via **new `thread/use-attachment-uploads.ts`** → POST `multipart/form-data` to the rich-content **`/api/chats/attachments`** upload action (`getActor()`-gated, `ensureSeeded()`, `platform.blobs.put(bytes, { contentType, filename })`, per-kind allowlist A6). Returns `{ id, storageKey, filename, contentType, size }`. The hook tracks `{ status:'uploading'|'done'|'error', progress }` per file (reuse the editor's `uploading`/`uploadError` status-bar pattern the rich-content plan cites).
3. **Enrich client-side** where needed: images get `width/height` (read from an `Image()` onload before upload); voice/audio get `durationMs` (+ `waveform` for voice); events get `kind:'event'`.
4. **Persist:** on submit, `sendChatMessage(conversationId, body, { attachments })` (rich-content action, extended with `attachments` in Feature 4) validates (count ≤ cap, each has a known `storageKey`, `contentType` in the allowlist) and passes to `platform.chat.sendMessage`, which already accepts `opts.attachments` and stores `ChatMessage.attachments`. **Empty body is allowed iff attachments exist** (rich-content Feature 5 service tweak — reused, not re-added).
5. **Serve:** bytes come back through the rich-content `canSee`-gated `/api/chats/attachments/[messageId]/[attachmentId]` route (A4).
6. **Render:** `message-row.tsx` switches on `kind` (Feature C).

**Sanitize / scheme-guard (extends rich-content D2/D5/D7).**
- `filename` is sanitized for `Content-Disposition` by the existing serve route (RFC 5987, CR/LF/quote stripped) — reused.
- `contentType` is **never echoed from the stored value for risky types** — the serve route's `decideServing` derives it (reused).
- The **`.ics` bytes** (Feature E) are built server-side by `serializeICalendar` from validated fields (never raw user HTML); the `EventInviteCard` renders view-model strings as React text nodes (no `dangerouslySetInnerHTML`), so no HTML sanitizer is needed for events — but any URL fields (meeting link/location) pass the existing `isSafeUrl`/`isSafeLinkUrl` scheme guard before rendering as `href`.
- **No client-supplied `kind`/`storageKey` is trusted:** the action re-derives/validates them; `kind` only ever selects a renderer and can be safely re-inferred from `contentType`.

**Files.** New `thread/use-attachment-uploads.ts`; modify `actions.ts` (`sendChatMessage` `attachments` validation — largely rich-content Feature 4) and the message view-model builder (image dims, `durationMs`, `waveform`, invite VM).

**Roadmap slot:** cross-cutting; lands incrementally with A/B/C.

---

### Feature E — Calendar-event compose

**What it is.** The "Calendar event" menu entry opens **new `thread/event-compose-modal.tsx`** (structural template = `create-channel-modal.tsx`): Title, Start date/time, End date/time (default +30 min), optional Location / meeting link, optional Notes, optional Guests (emails). Confirm → **new `createEventAttachmentAction`**:
- Validates fields (title non-empty, end ≥ start, URLs pass `isSafeLinkUrl`).
- Builds an iCalendar `REQUEST` via the **existing `serializeICalendar`** (organizer = `platform.owner`), encodes to bytes, stores via `platform.blobs.put(bytes, { contentType:'text/calendar; method=REQUEST', filename:'invite.ics' })`.
- Returns `Attachment{ kind:'event', contentType:'text/calendar', filename:'invite.ics', storageKey, size }`.
- The composer attaches it and sends (optionally with an accompanying note as the body).

**Rendering** = `EventInviteCard` (C4/A5). **No new calendar service, no new invite card.**

**Files.** New `thread/event-compose-modal.tsx`; new `createEventAttachmentAction` in `actions.ts`; reuse `serializeICalendar`, `EventInviteCard`, the invite-VM builder + RSVP action.

**Roadmap slot:** **Phase E** — depends on Phase A (menu) + reuses mail calendar infra.

---

## 4. Phased roadmap & exact files

**Ship order: A (menu shell) → C1/C3 (image + file render, mostly rich-content) → B (voice recorder + player) → C2 (audio render, ships with B) → E + C4 (calendar event).** Every phase is independently shippable; none needs a new container.

| Phase | Feature | New files | Modified files | Depends on |
|---|---|---|---|---|
| **A** | Attach menu shell | `thread/attach-menu.tsx`, `thread/use-attachment-uploads.ts` | `composer.tsx` (trigger + hidden inputs + draft chips), `types.ts` (draft-attachment VM) | rich-content **4c** (upload/serve route, `Attachment` union) |
| **C1/C3** | Image grid + lightbox; file card | `thread/image-grid.tsx`, `thread/image-lightbox.tsx` | `message-row.tsx` (switch on `kind`); server message-VM (image `width/height`) | A; reuses rich-content `attachment-card.tsx` |
| **B** | Voice recorder + playback | `thread/use-voice-recorder.ts`, `thread/voice-recorder-bar.tsx`, `thread/voice-player.tsx`, `thread/waveform.tsx` | `composer.tsx` (mount recorder bar), `message-row.tsx` (voice/audio player), `services/chat/src/domain/conversation.ts` (`kind` `audio`/`voice`, `durationMs`, `waveform`; `normalizeMessage` default), upload route (audio allowlist + caps A4/A6) | A, rich-content 4c |
| **C2** | Audio-file render | — (reuses `voice-player.tsx`) | `message-row.tsx` | B |
| **E + C4** | Calendar-event attach + render | `thread/event-compose-modal.tsx` | `actions.ts` (`createEventAttachmentAction`), `message-row.tsx` (`EventInviteCard`), server message-VM (invite VM from stored `.ics`), upload route (`text/calendar` allowlist A6) | A; reuses `serializeICalendar`, `EventInviteCard` |

**Domain change (once, Phase B):** widen `AttachmentKind` and add `durationMs`/`waveform` to `Attachment` in `services/chat/src/domain/conversation.ts`; set `kind ?? 'file'` in `normalizeMessage`'s attachment mapping (rich-content §7 rule). **This is the only domain-layer edit; it is additive and needs no migration.**

**Files created by this plan (all under `apps/webmail/app/mail/chats/thread/` unless noted):**
`attach-menu.tsx`, `use-attachment-uploads.ts`, `use-voice-recorder.ts`, `voice-recorder-bar.tsx`, `voice-player.tsx`, `waveform.tsx`, `image-grid.tsx`, `image-lightbox.tsx`, `event-compose-modal.tsx`.
**Files modified:** `composer.tsx`, `message-row.tsx`, `types.ts`, `apps/webmail/app/mail/chats/actions.ts`, `services/chat/src/domain/conversation.ts`, and the rich-content-owned `/api/chats/attachments/route.ts` (audio + calendar allowlist entries).

---

## 5. Test strategy

Follows the project 80%+ coverage rule (unit + integration + E2E) and the rich-content plan's "legacy row must round-trip" invariant.

**Unit (domain, `services/chat`).**
- `normalizeMessage` fills `kind ?? 'file'` on legacy attachment rows and preserves `image`/`audio`/`voice`/`event` when present; `durationMs`/`waveform` round-trip; a legacy attachment (no `kind`) renders as a file — the rich-content §7 back-compat test extended.
- Immutability: `normalizeMessage` returns a new object, never mutates input.

**Unit (client hooks/utils, jsdom).**
- `use-voice-recorder`: mock `MediaRecorder`/`getUserMedia`/`AudioContext`; assert start→stop yields a blob with the probed mime, correct `durationMs`, a fixed-length downsampled `waveform`, min-duration discard, max-duration auto-stop, and **teardown** (tracks stopped, `AudioContext.close`d, RAF cancelled) on both send and cancel and on unmount.
- `use-attachment-uploads`: mock `fetch`; per-file progress/error state, count-cap enforcement, image `width/height` enrichment.
- `waveform.tsx` renders a bar per sample; `voice-player` scrubber maps `timeupdate` → progress and click → seek.

**Integration (routes/actions).**
- Upload route: accepts each allowlisted category, rejects a disallowed type (415), oversized (413), empty (400), unauthenticated (401) — per-kind caps (A6).
- Serve route: `canSee` member gets bytes; non-member gets **404** (not 403); `audio/*` served inline, `text/calendar` forced attachment, dangerous types → octet-stream (inherited from mail's serve tests).
- `sendChatMessage` with `attachments` and empty body succeeds; empty body + no attachments still rejected; unknown `storageKey` rejected.
- `createEventAttachmentAction`: builds a parseable `.ics`, rejects `end < start` and unsafe URLs.

**E2E (Playwright, critical flows).**
- Open attach menu → pick an image → thumbnail appears in draft chips → send → image grid renders → click → lightbox opens.
- Record a voice note (mock/permit mic) → live timer/waveform → send → playback bubble renders → play advances the scrubber.
- Attach a document → file card with size + working download.
- Compose a calendar event → `EventInviteCard` renders in the thread with RSVP controls.
- SSR: the thread page server-renders with a voice/image/event message present (no `MediaRecorder`/`window` access at import/render).

**Security checks (before commit, per project security rules).**
- No client-trusted `kind`/`contentType`/`storageKey` bypasses server validation; serve route leaks nothing on authz failure (404); URL fields scheme-guarded; SVG excluded from image uploads; audio served with `nosniff` + CSP (inherited).

---

## 6. Reuse ledger & risks

### Reuse (what we do NOT rebuild)
| Concern | Existing asset (source) |
|---|---|
| Blob storage | `platform.blobs` (`AttachmentBlobStore`, `apps/webmail/lib/platform.ts`) |
| Upload route | rich-content `/api/chats/attachments` (its Feature 4) — widened for audio/calendar only |
| Serve route | rich-content `canSee`-gated `[messageId]/[attachmentId]` (cloned from mail's `app/api/attachments/[messageId]/[attachmentId]/route.ts`) |
| Attachment model | `Attachment` + `kind` union (`services/chat/src/domain/conversation.ts`, rich-content D1/Feature 5/8) |
| Inline images in body | existing `/api/images` path (unchanged) |
| Calendar `.ics` build | `serializeICalendar` (`@email-platform/calendar`) |
| Calendar event card | `EventInviteCard` (`apps/webmail/components/event-invite-card.tsx`) + invite-response action |
| Sanitize / scheme guard | `sanitizeEmailHtml`, `isSafeLinkUrl`/`isSafeUrl` (`@email-platform/ui`) |
| Authz | `canSee` (rich-content D7) |
| UI templates | `create-channel-modal.tsx` (modals), `thread-panel.tsx` (slide-over), editor upload status-bar |
| Action conventions | `getActor()`, `platform.owner`, `revalidateChats()`, `loadRoster()` |
| Recorder / player | browser-native `MediaRecorder`, Web Audio `AnalyserNode`, `<audio>` — no library |

### New (genuinely this plan)
Attach-menu shell; voice recorder hook + bar + player + waveform; image grid + lightbox; event-compose modal + `createEventAttachmentAction`; the `audio`/`voice`/`event` variants + `durationMs`/`waveform` on `Attachment`; audio/calendar entries on the upload allowlist.

### Risks
- **Cross-browser voice mime** (Chrome/Firefox `audio/webm;opus` vs Safari `audio/mp4`) — mitigated by `isTypeSupported` probing + storing the actual `contentType`; the player uses a native `<audio>` which decodes whatever was recorded. *(Low.)*
- **Mic leak / permission UX** — mitigated by a single `endRecording()` teardown + `useEffect` cleanup that stops tracks & closes the `AudioContext` on unmount/cancel/send. Tested explicitly. *(Low.)*
- **WebM duration header missing (Chrome)** — we compute `durationMs` from the recorder clock, not the blob header. *(Low.)*
- **SSR/import-time browser API access** — all media APIs confined to handlers/effects in `'use client'` files; an SSR E2E asserts a thread with media renders server-side. *(Low.)*
- **Upload-type widening affecting mail** — the audio/calendar allowlist lives on the **chat** upload route only; mail's route is untouched. *(Low.)*
- **Large voice/audio bloating the single-writer JSON store** — bytes go to `platform.blobs` (never inline in the message JSON); only small metadata (`durationMs`, ~64-sample `waveform`) rides on the `Attachment`. *(Low.)*

### Open decisions to confirm
1. **Voice send model:** auto-send on the send tap (WhatsApp default, recommended) vs drop into draft chips for an explicit send.
2. **Waveform renderer:** hand-rolled ~50-line SVG bar (recommended, zero dep) vs `wavesurfer.js` (BSD) for click-decoded waveforms of arbitrary audio files.
3. **Camera on desktop:** file-picker fallback (recommended) vs a `getUserMedia` still-capture UI.
4. **`kind` breadth:** keep `image`/`audio`/`voice`/`event` explicit (recommended) vs inferring from `contentType` at render (fewer domain fields, slightly more render-time logic).

---

## 7. Deployment summary

- **All phases:** **no new container.** Blob store, sanitizer, calendar serialization, and the invite card are already in the webmail image; the recorder/player are client-only.
- **No new WS, no new route** beyond widening the (rich-content-owned) chat upload route's allowlist. Bytes reuse the durable `/data` (or S3) blob volume mail/chat already share.
- **No paid services:** recording, waveform analysis, and playback are 100% browser-native; transcription and cloud media are explicitly out of scope.

---

## 8. Optional later entries (documented, not built)

- **Location** — a static map thumbnail + lat/lng; needs a free tile source (e.g. OSM static) and a geocode-free "share my location" via `navigator.geolocation`. Renders as a card linking out. Deferred.
- **Contact** — attach a vCard (`text/vcard`) built from the contacts service; renders a contact card, "Add to contacts" reuses the contacts service. Deferred; mirrors the calendar-event `.ics` pattern (A5) with vCard instead of iCal.
- **Poll** — a new lightweight domain type (options + per-user votes) rather than an attachment; larger scope, own plan. Deferred.

These reuse the same menu shell (Feature A) and, for Location/Contact, the same file-as-attachment path (A1) — so adding them later is additive and needs no rework of A–E.
