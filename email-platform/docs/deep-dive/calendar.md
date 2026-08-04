# calendar — Deep Dive

> Calendaring service for the Workspace-class Email Platform: recurring events with exceptions, iCalendar/iTIP (RFC 5545/5546) interop, free/busy + scheduling assistant, resource booking, sharing/delegation, reminders, CalDAV sync semantics, and read-only Google/Outlook overlays. Capability **CAP-CAL** (spec §4.15), acceptance criteria **SYS-CAL-001…009** (`services/calendar/README.md:9-14`).

All paths below are relative to `/Users/syamraju/Projects/Mailbox/email-platform/services/calendar/` unless prefixed with `apps/webmail/` (then relative to `/Users/syamraju/Projects/Mailbox/email-platform/`).

---

## 1. Source map — every file

Hexagonal layout (`README.md:23-33`): `src/domain` (pure, no I/O) → `src/application` (use-case orchestration over ports) → `src/ports` (interfaces) → `src/adapters` (concrete impls). Dependency direction is CI-enforced by dependency-cruiser.

### `src/domain/event.ts` (52 lines) — core entities
- `EventAttendee` (`:6-9`) — `{ email, partstat }`, partstat typed from `icalendar.ts`.
- `CalendarEvent` (`:11-33`) — the aggregate. Notable fields: `uid` (iCalendar identity, distinct from repo `id`), `rrule?` (raw RFC 5545 line, "with or without leading `RRULE:`" per `:25-26`), `exDates: Date[]`, `attendees`, `resourceId?`, `reminderMinutes: number[]` (lead minutes before start, `:30-31`), `sequence` (iTIP revision counter), `allDay?`, `conferencing?` (`:19-22`).
- `Resource` (`:35-39`) — `{ id, name, capacity }` (SYS-CAL-005).
- `ResourceBooking` (`:41-46`) — `{ resourceId, eventId, start, end }`.
- `Reminder` (`:48-52`) — `{ eventId, fireAt, fired }` (SYS-CAL-007).

### `src/domain/recurrence.ts` (195 lines) — SYS-CAL-001 RRULE subset
- Supported subset documented at `:3-6`: FREQ (DAILY/WEEKLY/MONTHLY/YEARLY), INTERVAL, COUNT, UNTIL, BYDAY (WEEKLY only), plus EXDATE/RDATE at the spec level.
- `WEEKDAY_INDEX` (`:14-22`), `RecurrenceRule` (`:24-30`), `RecurrenceSpec` (`:32-39` — carries `exDates` matched "by exact start instant" and `rDates`).
- `parseRRule` (`:44-74`) — case-insensitive key parse; unsupported FREQ → `ValidationError` (`:52-54`); `INTERVAL` clamped to ≥1 (`:57`); **date-only UNTIL is extended to end-of-day** (`:60-66`): a bare `YYYYMMDD` UNTIL is inclusive per RFC 5545, so it becomes `at + 86_400_000 − 1_000` ms (23:59:59 of that day) rather than cutting the final day at 00:00Z.
- `parseICalDate` (`:77-91`) — accepts `YYYYMMDD` or `YYYYMMDDTHHMMSS[Z]`, always constructed via `Date.UTC`.
- `formatICalDate` (`:93-99`) — always emits the UTC `...Z` basic form.
- `addInterval` (`:101-118`) — adds *n* whole units to a **base** date with `setUTC*` calls.
- `expandOccurrences` (`:126-181`) — two expansion paths, both bounded by `hardCap = 1000` iterations (`:130`):
  1. **WEEKLY+BYDAY path** (`:143-166`): rewinds to the Sunday of the week containing `start` (`:146-148`, subtracting `WEEKDAY_INDEX[dayCode(start)] * DAY_MS`), then walks week-by-week emitting matching weekdays; candidates before `start` are skipped (`:154`); COUNT counts *emitted* occurrences even if outside the range (`:157-159`); loop exits early when past `rangeEnd` and no COUNT (`:163`).
  2. **General path** (`:168-179`): each occurrence is recomputed **from the original `start`** as `addInterval(start, freq, step * interval)` (`:172`) — never incrementally from the previous occurrence — which keeps the stored UTC instant stable across DST transitions and avoids month-length drift (e.g. Jan 31 + 1 month twice ≠ Jan 31 + 2 months).
- `finalize` (`:187-195`) — merges `rDates` (skipping ones EXDATE'd or outside range, deduped by instant) and sorts ascending.

### `src/domain/icalendar.ts` (252 lines) — SYS-CAL-002/008 serialization + parsing
- Types: `ITipMethod` (`:8` — PUBLISH/REQUEST/REPLY/CANCEL), `PartStat` (`:10` — NEEDS-ACTION/ACCEPTED/DECLINED/TENTATIVE), `VEventAttendee` (`:12-17`, with `cn` display name), `VEvent` (`:19-34`, with `allDay`, `organizerName`, `sequence`).
- `escapeText`/`unescapeText` (`:36-50`) — RFC 5545 text escaping (`\` `;` `,` newline), inverse order on unescape.
- `quoteParam` (`:52-55`) — quotes CN parameters containing spaces/delimiters, stripping embedded quotes.
- **`zonedWallTimeToInstant`** (`:63-97`) — library-free IANA-zone conversion using the *single-offset-correction* trick: guess the wall time as if UTC, format that instant back into the target zone via `Intl.DateTimeFormat` (`hourCycle: 'h23'`), and subtract the observed difference (`return new Date(guess - (shown - guess))`, `:93`). Documented correct **except for wall times inside a DST transition gap** (`:59-61`). Unknown zone falls back to the UTC guess (`:94-96`).
- `parseDateTimeValue` (`:103-132`) — DTSTART/DTEND dispatch: `VALUE=DATE`/date-only → UTC midnight + `allDay: true` (`:108-112`); trailing `Z` → UTC (`:118-123`); `TZID=` → `zonedWallTimeToInstant` (`:124-129`); floating local time → host-local `new Date(...)` (`:130-131`).
- `serializeICalendar` (`:135-163`) — VCALENDAR wrapper with `PRODID:-//Email Platform//Calendar//EN`, optional `METHOD:` (`:141`), ORGANIZER/ATTENDEE with `CN=` and `PARTSTAT=` params (`:149-156`), RRULE line normalized (`:157-158`), `SEQUENCE` defaulting to 0 (`:159`), joined with **CRLF** (`:162`).
- `parseICalendar` (`:166-252`) — unfolds RFC 5545 line folding first (`text.replace(/\r\n[ \t]/g, '')`, `:167`), splits `NAME;PARAM=V:value`, dequotes params (`:184`), handles METHOD/UID/SUMMARY/LOCATION/DESCRIPTION/DTSTART/DTEND/ORGANIZER (strips `mailto:`, captures CN)/ATTENDEE/RRULE/SEQUENCE; missing UID/DTSTART/DTEND/SUMMARY → `ValidationError` (`:248-250`).

### `src/domain/freebusy.ts` (52 lines) — SYS-CAL-003
- `overlaps` (`:10-12`) — half-open interval overlap.
- `mergeBusy` (`:15-27`) — sort-then-coalesce; note it extends `last.end` **by mutation** of the merged accumulator entry (`:21`) — local to the function's own output objects, inputs untouched.
- `combineBusy` (`:30-32`) — flat merge across attendees.
- `findFreeSlots` (`:38-52`) — slides a `durationMs` window from `windowStart` in `stepMs` steps (default 30 min, `:43`), keeping candidates that overlap no merged busy interval.

### `src/domain/access.ts` (32 lines) — SYS-CAL-004
- `CalendarPermission` ladder `none < freebusy < read < write < manage` via `RANK` (`:5-13`).
- `CalendarGrant` (`:15-18`); `effectivePermission` (`:20-28`) — owner is always `manage`, otherwise the user's grant or `none`; `canAtLeast` (`:30-32`).

### `src/domain/caldav-sync.ts` (54 lines) — SYS-CAL-006
- RFC 6578-style ctag/etag delta as pure functions (`:1-5`). `computeSync` (`:28-43`): equal ctags → `upToDate` (`:33-35`); otherwise `changed` = server resources whose etag differs from the client copy (also covers client-missing), `removedHrefs` = client hrefs absent on the server (`:39-40`).
- `SyncCapabilities` + `defaultSyncCapabilities` (`:46-54`) — advertises CalDAV + mobile with verified clients Thunderbird and Apple Calendar.

### `src/domain/external-calendar.ts` (61 lines) — SYS-CAL-009
- `CalendarProvider` = `'google' | 'outlook'` (`:11`), `ConnectionStatus` = `'connected' | 'error'` (`:14`).
- `OAuthTokens` (`:17-23`) — `accessToken`, optional `refreshToken`, `expiresAt` epoch-ms, `scope`. "Held server-side only — never sent to the browser" (`:16`).
- `CalendarConnection` (`:30-42`) — `id` (ours), `ownerEmail` (webmail user), `accountEmail` (external account), `displayName`, `color` (UI token fragment), `status`, `createdAt`, `tokens`, `error?`.
- `ExternalCalendarEvent` (`:45-53`) — read-only overlay event `{ connectionId, uid, title, start, end, allDay, location? }`.
- `CONNECTION_COLORS` cycle (`:56`) — highlight/success/warning/destructive; `providerLabel` (`:59-61`).

### `src/application/calendar-service.ts` (536 lines) — the main use-case class
- `CalendarPolicy` (`:25-28`) — `externalSharingAllowed`, `resourceBookingAllowed`.
- `CalendarDeps` (`:30-37`) — repo, clock, ids, notifications, imip, policy.
- `CreateEventInput` (`:39-53`), `UpdateEventPatch` (`:56-67`, all-optional; `rrule?: string | null` where `null` clears), `EventScope` = `'all' | 'single'` (`:70`), `Occurrence` (`:72-76`).
- `CalendarService` (`:78-494`) — detailed in §3. Helpers `applyPatch` (`:500-520`) and `toVEvent` (`:522-536`).

### `src/application/external-calendar-service.ts` (138 lines)
- `ExternalCalendarDeps` (`:12-17`), `ProviderStatus` (`:20-24`).
- `ExternalCalendarService` (`:31-138`): `connector()` lookup (`:34-38`), `providers()` (`:41-47`), `isConfigured` (`:49-51`), `beginConnect` (`:54-59`), `completeConnect` (`:62-89`), `listConnections` (`:91-93`), `removeConnection` with ownership check (`:96-103`), `overlayEvents` (`:110-137`). Detailed in §3.

### `src/ports/outbound/ports.ts` (41 lines)
- `Clock` (`:4-6`), `IdGenerator` (`:8-10`).
- `CalendarRepo` (`:12-31`) — 13 methods across four concerns: events (put/get/remove/eventsByCalendar/eventsByAttendee), resources+bookings (putResource/getResource/bookingsForResource/putBooking/removeBookingsForEvent), grants (setGrant/grants), reminders (putReminder/dueReminders/markReminderFired).
- `NotificationPort` (`:34-36`) — `notify(event, 'email' | 'in_app' | 'push')` (SYS-CAL-007).
- `ImipPort` (`:39-41`) — `send(to, subject, icalendar, method)` (SYS-CAL-002).

### `src/ports/outbound/external-ports.ts` (55 lines)
- `CalendarConnectionRepo` (`:9-14`) — put/get/listByOwner/remove.
- `AuthorizeInput` (`:17-22`) — `state` (anti-CSRF) + `redirectUri`.
- `CalendarConnector` (`:30-47`) — `provider`, `isConfigured()`, `authorizeUrl`, `exchangeCode` (→ tokens + accountEmail), `listEvents` (read-only `[from, to)`).
- `ConnectorNotConfiguredError` (`:50-55`) — thrown by any connector method when the deployment lacks client credentials, so the UI can show a "set up credentials" state (`:24-29`).

### `src/adapters/outbound/in-memory.ts` (102 lines)
- `SystemClock` (`:11-15`); `SequentialIds` (`:17-24`) — per-prefix in-memory counter (`evt-1`, `evt-2`, …), **resets on every process start**.
- `InMemoryCalendarRepo` (`:26-88`) — Maps/arrays for all four concerns; `eventsByAttendee` matches organizer OR attendee (`:45-49`); `setGrant` replaces per userId (`:67-72`); `markReminderFired` matches `(eventId, fireAt)` (`:83-87`).
- `CapturingNotifications` (`:90-95`) and `CapturingImip` (`:97-102`) — test/demo doubles that record calls.

### `src/adapters/outbound/file-store.ts` (236 lines) — durable events
- `JsonKeyedStore<T>` (`:20-88`) — "durable, mtime-aware keyed JSON store" (`:13-19`): in-memory Map hydrated from a JSON array file; reads `stat()` first and re-hydrate when mtime changed (`:45`), so a separate reader process observes another process's writes; ENOENT → empty store (`:37-41`), **any other stat/read/parse failure propagates loudly** (`:42-46`); writes serialized on a `writeChain` promise, atomic temp-file + `rename`, mode `0600` (`:61-71`). This calendar copy adds `toJson`/`fromJson` hooks so Date fields survive the round-trip (`:17-19`, `:28-29`) — see §5.
- `StoredEvent` (`:91-109`) + `eventToJson` (`:111-131`) + `eventFromJson` (`:133-154`) — ISO-string Date mapping with defensive defaults on read (`exDates ?? []`, `attendees ?? []`, `reminderMinutes ?? []`, `sequence ?? 0`, `:148-152`).
- `FileCalendarRepo` (`:165-236`) — **persists EVENTS ONLY** to `<dir>/calendar-events.json` (`:173-179`); resources, bookings, grants and reminders remain plain in-memory members (`:167-170`) matching `InMemoryCalendarRepo` behaviour — documented as "transient scheduling state … the platform re-registers at boot" (`:161-164`). See §5.

### `src/adapters/outbound/connection-store.ts` (86 lines) — durable OAuth connections
- `InMemoryConnectionRepo` (`:7-22`).
- `StoredConnection` (`:25-27`) — only `createdAt` needs ISO conversion (`:29-34`).
- `FileConnectionRepo` (`:41-86`) — whole-array read/write of `<dir>/calendar-connections.json` (`:46`), atomic temp+rename `0600` "the file holds OAuth tokens" (`:38-39`, `:60-68`); no mtime cache (connections are few and rarely mutated, `:39-40`).

### `src/adapters/outbound/oauth-connectors.ts` (232 lines) — Google/Outlook OAuth + read APIs
- `ConnectorConfig` (`:13-16`) — clientId/clientSecret from env.
- `ProviderSpec` (`:19-28`) — static per-provider endpoints, scope, extra authorize params, `accountEmail()` and `events()` fetchers.
- `GOOGLE` spec (`:41-82`) — `accounts.google.com/o/oauth2/v2/auth` + `oauth2.googleapis.com/token`; scope `openid email …calendar.readonly` (`:45`); `access_type=offline&prompt=consent` to obtain a refresh token (`:46`); email via OpenID userinfo (`:47-53`); events via `calendars/primary/events?singleEvents=true&orderBy=startTime` with `timeMin/timeMax` (`:54-68`); all-day inferred from missing `start.dateTime` (`:70`), date-only values suffixed `T00:00:00Z` (`:75-76`).
- `OUTLOOK` spec (`:84-121`) — `login.microsoftonline.com/common/oauth2/v2.0/*`; scope includes `offline_access` + `graph.microsoft.com/Calendars.Read` (`:88`); email via Graph `/me` (`mail ?? userPrincipalName`, `:90-96`); events via Graph `/me/calendarView` (`:97-110`); **start/end are built by appending a literal `Z` to Graph's `dateTime`** (`:115-116`) — see §8.
- `OAuthCalendarConnector` (`:129-208`) — one class, spec-parameterized; `isConfigured` = both credentials present (`:139-141`); every provider-touching method calls `assertConfigured()` first (`:143-145`, `:148`, `:166`, `:205`); `authorizeUrl` builds the consent URL (`:147-157`); `exchangeCode` posts the standard authorization-code form, maps `expires_in` → absolute `expiresAt` (`:159-194`); `listEvents` delegates to the spec (`:196-207`).
- Factories `googleConnector`/`outlookConnector`/`connectorsFromEnv` (`:211-232`) — env keys `GOOGLE_CALENDAR_CLIENT_ID/SECRET`, `OUTLOOK_CALENDAR_CLIENT_ID/SECRET` (`:221-232`).

### `src/index.ts` (102 lines) — public surface + composition roots
- Re-exports every domain module, both services, ports, and all adapters (`:1-37`).
- `DEFAULT_POLICY` (`:59-62`) — both policy flags `true`.
- `createCalendar(overrides)` (`:64-83`) — defaults: `InMemoryCalendarRepo`, `CapturingNotifications`, `CapturingImip`, `SystemClock`, **`SequentialIds`** (`:78-79`), `DEFAULT_POLICY`. Returns `{ service, repo, notifications, imip }`.
- `createExternalCalendar(overrides)` (`:90-102`) — defaults: `InMemoryConnectionRepo`, `connectorsFromEnv(process.env)` (unconfigured until env credentials exist), `SequentialIds`, `SystemClock` (`:94-100`).

### Tests
- `tests/unit/calendar.test.ts` (374 lines) — recurrence, round-trip, RSVP, free/busy, booking, delegation, reminders, update/delete scopes, file-repo round-trip. Details in §7.
- `tests/unit/invitation.test.ts` (136 lines) — Google-style zoned invite parsing + `respondToInvitation` semantics.
- `tests/unit/caldav-sync.test.ts` (37 lines) — computeSync delta cases.
- `tests/unit/external-calendar.test.ts` (185 lines) — external service with a `FakeConnector`, plus real connector URL building.

---

## 2. Domain model — fields and invariants

### CalendarEvent (`src/domain/event.ts:11-33`)

| Field | Type | Notes / invariants |
| --- | --- | --- |
| `id` | `string` | Repo key, generated `ids.next('evt')` (`calendar-service.ts:88`). |
| `uid` | `string` | iCalendar identity. Locally-created events: `` `${id}@email-platform` `` (`calendar-service.ts:91`); imported invitations keep the sender's UID (`:299`, `:347`). Upserts key on it (`:342-345`). |
| `calendarId` | `string` | Owning calendar. Webmail convention: `cal:<email>` (`apps/webmail/lib/platform.ts:599-601`). |
| `organizer` | `string` | Email; empty string when an import had none (`calendar-service.ts:301`). |
| `summary` | `string` | Required (parser enforces presence on import, `icalendar.ts:248-250`). |
| `location`, `description`, `conferencing` | `string?` | Free text; `conferencing` is a join link (`event.ts:21-22`). |
| `allDay` | `boolean?` | Set from `VALUE=DATE` DTSTART on import (`icalendar.ts:108-112`). |
| `start`, `end` | `Date` | **Invariant: `end > start`** — enforced on create (`calendar-service.ts:83-85`) and on every patched update via `assertOrder` (`:198`, `:204`, `:229-233`). |
| `rrule` | `string?` | Raw RRULE; validated by `parseRRule` on create (`:86`) and on patch (`applyPatch:511-517`); `null` in a patch clears it (`:512-513`). |
| `exDates` | `Date[]` | Excluded occurrence start instants; grows via `excludeOccurrence` (`:140-147`) and single-scope edits (`:174-178`). Matched by exact instant (`recurrence.ts:35`, `:133`). |
| `attendees` | `EventAttendee[]` | partstat lifecycle NEEDS-ACTION → ACCEPTED/DECLINED/TENTATIVE via `rsvp` (`:276-291`) / `respondToInvitation` (`:335-383`). |
| `resourceId` | `string?` | Booked room/resource; booking created before the event is stored (`:109-111`). |
| `reminderMinutes` | `number[]` | Lead minutes; converted to `Reminder` rows at create time only (`:459-464`). Negative values are legal and mean *after* start (used by the chat all-day mention: fire at 09:00 local, `apps/webmail/app/mail/chats/actions.ts:69-74`). |
| `sequence` | `number` | Bumped +1 on scope-'all' updates (`:203`); override events restart at 0 (`:194`). |

### Recurrence (`src/domain/recurrence.ts`)
Invariants: INTERVAL ≥ 1 (`:57`); unsupported FREQ rejected (`:52-54`); date-only UNTIL inclusive of its whole day (`:63-66`); expansion capped at 1000 iterations (`:130`); occurrences recomputed from the series start so the UTC instant never drifts across DST (`:172`; test `calendar.test.ts:46-55`); RDATEs never duplicate an emitted instant and lose to EXDATE (`:189-192`).

### Attendee partstat (`src/domain/icalendar.ts:10`)
`NEEDS-ACTION | ACCEPTED | DECLINED | TENTATIVE`. Missing PARTSTAT on parse defaults to NEEDS-ACTION (`:232`, `calendar-service.ts:312`, `:360`).

### Resources & bookings (`src/domain/event.ts:35-46`)
Invariant: no two bookings for the same resource may overlap — enforced in `bookResource` (`calendar-service.ts:443-449`) via `overlaps`; not atomic (§8). Bookings are removed when their event is cancelled (`:127`).

### Reminders (`src/domain/event.ts:48-52`)
One row per `(eventId, fireAt)`; `fired` flips once via `markReminderFired` (`in-memory.ts:83-87`). Due = `!fired && fireAt <= now` (`in-memory.ts:80-82`, `file-store.ts:228-230`).

### Grants (`src/domain/access.ts`)
Owner is implicitly `manage` (`:25`); one grant per userId per calendar (replace-on-set, `in-memory.ts:67-72`); permissions form a total order via `RANK` (`:7-13`).

### External connections (`src/domain/external-calendar.ts`)
Invariants: tokens never cross to the client (page maps to `CalendarConnectionVM` without tokens, `apps/webmail/app/mail/calendar/page.tsx:57-69`); colors cycle deterministically by count-of-existing (`external-calendar-service.ts:72-73`); only the owner may remove a connection (`:96-103`).

---

## 3. Application logic

### Event CRUD with recurrence (SYS-CAL-001)
- **createEvent** (`calendar-service.ts:82-116`): validates order and RRULE up front; books the resource *before* persisting the event (`:109-111`) so a `ConflictError` aborts creation; persists; then materializes reminders (`:114`).
- **occurrencesInRange** (`:236-259`): non-recurring events contribute iff they overlap the window (`:241-245`); recurring events expand via `expandOccurrences` with their `exDates`, each occurrence given the master's duration (`:247-256`); results sorted by start (`:258`). Override events created by single-scope edits are ordinary non-recurring events in the same calendar, so the series-minus-EXDATE plus overrides composes naturally (test `calendar.test.ts:261-270`).

### Scoped edits and deletes — override events
- **updateEvent** (`:160-207`):
  - scope `'all'` (default): applies the patch to the master with `sequence + 1` (`:203`), master edited in place; the entire series changes (test `:201-231`).
  - scope `'single'` (requires `occurrenceStart`, else `ValidationError` `:170-172`; non-recurring → `ValidationError` `:169`): (1) the master gains an EXDATE for `occurrenceStart` (`:174-178`); (2) a **new non-recurring override event** is created — copy of the master with a fresh id/uid, `rrule: undefined`, `exDates: []`, `sequence: 0`, defaulting to the occurrence's own window (`occurrenceStart` + master duration) so a pure detach lands on the right slot, with an explicit start/end in the patch winning (`:181-197`); order re-asserted (`:198`). Returns the override.
- **deleteEvent** (`:213-227`): scope `'single'` → `excludeOccurrence` (EXDATE only); scope `'all'` → `cancelEvent`, which requires `write` permission, removes bookings, deletes the event, and emails attendees an iTIP **CANCEL** (`:124-137`).
- `applyPatch` (`:500-520`) is immutable and key-presence-driven — only keys present in the patch are touched; `rrule: null` clears recurrence, an rrule string is re-validated before being accepted.

### iTIP/iMIP flows (SYS-CAL-002)
- **invite** (`:262-273`): requires ≥1 attendee; serializes METHOD:REQUEST and hands it to `ImipPort.send`; returns the ics text.
- **rsvp** (`:276-291`): organizer-side partstat recording for a known attendee (NotFound otherwise); emails the organizer a REPLY. Note: this method mutates the found attendee row in place (`:280`) before `putEvent` — an exception to the service's otherwise-immutable style (cf. the explicit immutability comment at `:143`).
- **importInvitation** (`:294-319`): parses an inbound ics and stores it as a new event (sender's UID preserved, reminders empty).
- **findByUid** (`:326-328`): reading-surface lookup so an invite card can overlay the viewer's *stored* participation status — "the `.ics` bytes on the email never change, so without this a saved RSVP would still render as 'Awaiting' after a reload" (`:321-325`).
- **respondToInvitation** (`:335-383`) — the attendee-side flow:
  - **Upsert by UID** (`:342-364`): if an event with the invite's UID already exists in the calendar it is used as the base; otherwise a new event is built from the parsed VEVENT. Responding twice never duplicates (test `invitation.test.ts:121-135`).
  - **Case-insensitive attendee match fix** (`:365-371`): the responder is matched to their attendee row by `email.toLowerCase()` comparison. Rationale in-code: "Google/Outlook ICS often carries a differently-cased mailto: than our session email, and an exact match would APPEND a duplicate attendee row instead of updating the real one (leaving the original stuck at NEEDS-ACTION)". If no row matches at all, the responder is appended with their partstat (`:371`).
  - When the invite names an organizer distinct from the responder, an iTIP REPLY is emailed via the iMIP port (`:374-381`).

### Free/busy + scheduling assistant (SYS-CAL-003)
- **freeBusy** (`:386-397`): per user, `eventsByAttendee` (organizer or attendee) filtered to window-overlap, then `combineBusy`. Uses the stored `start`/`end` only — recurring events contribute just their master instance (§8).
- **suggestSlots** (`:399-407`): freeBusy + `findFreeSlots` at the default 30-minute step.

### Sharing/delegation (SYS-CAL-004)
- **share** (`:410-421`): actor must hold `manage`; then the grant is set. Lines `:417-419` contain the **empty `externalSharingAllowed` guard** — an `if` whose body is only a comment ("internal grants always allowed; this guard is a placeholder for external-domain checks") — the policy flag is currently a no-op (§8).
- **permissionFor** (`:423-430`) and `assertPermission` (`:482-493`) resolve effective permission from grants + ownership.

### Resource booking (SYS-CAL-005)
- **bookResource** (`:437-456`): policy-gated (`PermissionDeniedError` when `resourceBookingAllowed` is false); resource must exist; then a **read-then-write** overlap check over `bookingsForResource` → `ConflictError` on overlap → `putBooking`. The header comment says "atomic double-book prevention" (`:432`) but atomicity holds only under the single-writer/single-process assumption — there is no lock or compare-and-swap between the read and the write (§8).

### Reminders (SYS-CAL-007)
- **scheduleReminders** (`:459-464`): one `Reminder` per configured lead minute, `fireAt = start − minutes`, called **only from createEvent** (`:114`).
- **fireDueReminders** (`:467-480`): fetches due rows against `clock.now()`, notifies each configured channel per event (default `['email','in_app']`), marks fired, returns the count. Events deleted since scheduling are skipped (`:474`).

### CalDAV sync (SYS-CAL-006)
Pure `computeSync` (§1) — no wire protocol in this service; the domain function is the verifiable core (`caldav-sync.ts:2-5`).

### External calendars (SYS-CAL-009)
- **completeConnect** (`external-calendar-service.ts:62-89`): exchanges the code, derives `displayName` = "Google Calendar · account@…", picks the next colour in `CONNECTION_COLORS` by existing-connection count, persists with `status: 'connected'`.
- **overlayEvents** (`:110-137`) — resilience contract: each connection is pulled **independently inside its own try/catch**; a failing pull persists `status: 'error'` with the message and contributes zero events "so one broken account never breaks the grid"; a subsequent successful pull auto-clears the error back to `connected` (`:125-127`). Verified by test `external-calendar.test.ts:145-160`.

---

## 4. Ports & adapters

| Port | Methods | Production adapter | Test/demo adapter |
| --- | --- | --- | --- |
| `CalendarRepo` (`ports.ts:12-31`) | events / resources+bookings / grants / reminders | `FileCalendarRepo` (`file-store.ts:165-236`) — events durable, rest in-memory | `InMemoryCalendarRepo` (`in-memory.ts:26-88`) |
| `NotificationPort` (`ports.ts:34-36`) | `notify(event, channel)` | `ReminderEmailNotifier` in webmail (`apps/webmail/lib/platform.ts:228-252`) | `CapturingNotifications` (`in-memory.ts:90-95`) |
| `ImipPort` (`ports.ts:39-41`) | `send(to, subject, ics, method)` | `MailboxImip` in webmail (`apps/webmail/lib/platform.ts:165-193`) | `CapturingImip` (`in-memory.ts:97-102`) |
| `Clock` / `IdGenerator` (`ports.ts:4-10`) | `now()` / `next(prefix)` | `SystemClock` / `SequentialIds` (`in-memory.ts:11-24`) — **no RandomIds exists in this package** (§8) | `FakeClock` from `@email-platform/testkit` in tests |
| `CalendarConnectionRepo` (`external-ports.ts:9-14`) | put/get/listByOwner/remove | `FileConnectionRepo` (`connection-store.ts:41-86`) | `InMemoryConnectionRepo` (`connection-store.ts:7-22`) |
| `CalendarConnector` (`external-ports.ts:30-47`) | isConfigured/authorizeUrl/exchangeCode/listEvents | `OAuthCalendarConnector` via `googleConnector`/`outlookConnector` (`oauth-connectors.ts:129-232`) | `FakeConnector` (`tests/unit/external-calendar.test.ts:17-44`) |

Connectors are **dormant until env credentials are set**: `connectorsFromEnv` builds both providers from `GOOGLE_/OUTLOOK_CALENDAR_CLIENT_ID+SECRET` (`oauth-connectors.ts:221-232`), `isConfigured()` is false with either missing, and any provider-touching call throws `ConnectorNotConfiguredError` (`:143-145`). The real HTTP endpoints are never exercised by tests — tests use `FakeConnector` and only assert consent-URL construction for the real ones (`external-calendar.test.ts:163-185`).

---

## 5. Persistence ("DB") schema

### `FileCalendarRepo` — events only

Location: `<CALENDAR_STORE_DIR>/calendar-events.json`. The webmail composition root resolves the dir as `CALENDAR_STORE_DIR` env, else `<IDENTITY_STORE_DIR>/calendar`, else no file repo at all (in-memory, demo profile) (`apps/webmail/lib/platform.ts:299-309`).

File format: a pretty-printed JSON **array** of `StoredEvent` records (`file-store.ts:65-66`), keyed in memory by `id`. Written atomically (`.tmp` + rename, mode `0600`), re-read on mtime change.

`StoredEvent` field-by-field (`file-store.ts:91-109`; Date↔ISO hooks at `:111-154`):

| Field | JSON type | Round-trip rule |
| --- | --- | --- |
| `id`, `uid`, `calendarId`, `organizer`, `summary` | string | verbatim |
| `location`, `description`, `conferencing`, `rrule`, `resourceId` | string? | verbatim, omitted when undefined |
| `allDay` | boolean? | verbatim |
| `start`, `end` | string (ISO 8601) | `Date.toISOString()` on write (`:122-123`); `new Date(iso)` on read (`:145-146`) |
| `exDates` | string[] (ISO) | mapped both ways (`:125`, `:148`); missing → `[]` |
| `attendees` | `{email, partstat}[]` | verbatim; missing → `[]` |
| `reminderMinutes` | number[] | verbatim; missing → `[]` |
| `sequence` | number | missing → `0` (`:152`) |

Example record:

```json
{
  "id": "evt-1",
  "uid": "evt-1@email-platform",
  "calendarId": "cal:me@acme.com",
  "organizer": "me@acme.com",
  "summary": "Roadmap review",
  "description": "Q2 planning",
  "conferencing": "https://meet.example/roadmap",
  "start": "2026-03-01T14:00:00.000Z",
  "end": "2026-03-01T15:00:00.000Z",
  "rrule": "FREQ=WEEKLY;COUNT=3",
  "exDates": ["2026-03-08T14:00:00.000Z"],
  "attendees": [{ "email": "ada@partner.com", "partstat": "NEEDS-ACTION" }],
  "reminderMinutes": [10],
  "sequence": 0
}
```

**Resources, bookings, grants and reminders are deliberately NOT persisted** (`file-store.ts:161-170`): they live in plain in-memory members of `FileCalendarRepo`, exactly like `InMemoryCalendarRepo`. The stated contract is that they are "transient scheduling state (SYS-CAL-005/007) that the platform re-registers at boot". In practice the webmail composition root re-registers only **reminders** at boot: once per process, it walks every identity user's `cal:<email>` events and re-derives future `Reminder` rows from each event's `reminderMinutes` (`apps/webmail/lib/platform.ts:321-341`). Reminders that became due while the process was down are intentionally dropped — "a late 'reminder' for a past instant is noise, and re-adding them would double-send anything fired just before the restart" (`:318-320`). Nothing currently re-registers resources or grants at boot (no callers of `registerResource`/`setGrant` exist in webmail), so those features are effectively per-process today.

### `FileConnectionRepo` — OAuth tokens file

Location: `<CALENDAR_STORE_DIR>/calendar-connections.json` (`connection-store.ts:46`; wired at `apps/webmail/lib/platform.ts:345-348`). JSON array of `StoredConnection` = `CalendarConnection` with `createdAt` as ISO string (`:25-34`). **This file contains live OAuth access/refresh tokens** — hence mode `0600` on every write (`:64`). Example:

```json
{
  "id": "cxn-1",
  "ownerEmail": "me@acme.com",
  "provider": "google",
  "accountEmail": "me@gmail.com",
  "displayName": "Google Calendar · me@gmail.com",
  "color": "highlight",
  "status": "connected",
  "createdAt": "2026-07-05T00:00:00.000Z",
  "tokens": { "accessToken": "ya29...", "refreshToken": "1//...", "expiresAt": 1783300000000, "scope": "openid email ..." }
}
```

### Id-generation pairing requirement

The tasks/mailbox/chat services pair their durable file repos with a UUID-based `RandomIds` because `SequentialIds` restarts at 1 on boot and collides with persisted records. **The calendar package exports no RandomIds and the webmail composition passes no `ids` override to `createCalendar`** (`apps/webmail/lib/platform.ts:305-309`), so a durable calendar deployment currently runs `FileCalendarRepo` + `SequentialIds` (`src/index.ts:78-79`) — a restart makes `ids.next('evt')` yield `evt-1` again, and the next created event will overwrite a persisted `evt-1` via `putEvent` upsert. This is the exact footgun the sibling services document and guard by convention; the calendar composition does not (§8).

---

## 6. UI flow (webmail)

### `/mail/calendar` page
- `apps/webmail/app/mail/calendar/page.tsx` — `force-dynamic` server component (`:18`). Computes the Sun–Sat window from `?week=YYYY-MM-DD` (`:128-131`), calls `platform.calendar.occurrencesInRange(platform.calendarId, weekStart, weekEnd)` (`:133-137`), pulls external connections + `overlayEvents` for the same window (`:143-153`) and provider statuses (`:154`), then renders `<CalendarView/>` with everything flattened into serializable VMs (`calendar-types.ts:1-9`). External overlay events become read-only occurrences with synthetic calendar id `ext:<connectionId>` (`page.tsx:72-89`); OAuth tokens never enter a VM (`:57`, `calendar-types.ts:29`). OAuth-return query params become a one-off success/error banner (`:27-55`).
- `calendar-view.tsx` — client shell owning view state (`:54-59`): week navigation pushes `?week=` so the server re-windows (`:97-102`); empty-slot click creates a 30-minute "New event" and selects it (`:41-42`, `:113-124`); `onSave`/`onDelete` forward the recurring-scope choice, sending `occurrenceStart` only for scope `'single'` (`:126-163`); clicking a read-only overlay event does *not* open the editor (`:210-213`); Day/Month view modes render a "Coming soon" placeholder (`:218-225`).
- `week-grid.tsx` (`:107-…`) renders the 7-day grid with multi-timezone gutters; `event-editor.tsx` is the right-hand editor — for recurring events every save/delete first routes through a scope dialog ("This event" vs "All events") and forwards the chosen scope (`event-editor.tsx:36-38`, `:80-109`, dialog at `:339`); `repeat-editor.tsx` builds/parses/describes RRULEs client-side (`buildRRule:76`, `parseRepeatParts:93`, `describeRRule:122`).

### Calendar server actions (`apps/webmail/app/mail/calendar/actions.ts`)
- `createEvent` (`:20-49`) — session-gated (`getActor()`), organizer = `platform.owner`, calendar = `platform.calendarId`, revalidates `/mail/calendar`.
- `updateEvent` (`:55-98`) — translates **only the keys the caller supplied** into an `UpdateEventPatch` (`:74-86`) so omitted fields keep prior values, then forwards `scope`/`occurrenceStart` to the service.
- `deleteEvent` (`:104-122`) — forwards scope semantics.
- `sendInvite` (`:129-138`) — calls `platform.calendar.invite(id)`. Its doc comment (`:124-128`) says delivery is "captured by the port, not sent" — that reflects the package-default `CapturingImip`; in the webmail composition the wired port is `MailboxImip`, which really sends (see below). The comment is stale relative to the platform wiring (§8).

### OAuth connect flow
- `GET /api/calendar/connect/[provider]` (`apps/webmail/app/api/calendar/connect/[provider]/route.ts`) — requires a session (`:37-38`); validates the provider (`:40-43`); unconfigured providers bounce back with `calendarError=not_configured` (`:44-48`); otherwise generates a random `state`, stores `provider:state` in the httpOnly `ep_calcx_state` cookie (10-min TTL, Secure policy mirroring the session cookie, `:13-19`, `:56-64`), and redirects to `beginConnect`'s consent URL. The redirect URI is built from the *externally registered* origin, never `request.url` (`:50-51`).
- `GET /api/calendar/connect/[provider]/callback` (`callback/route.ts`) — verifies the state param against the cookie (`:49-51`), maps provider-declined OAuth errors to `calendarError=declined` (`:46-48`), calls `completeConnect` with a byte-identical redirect URI (`:53-62`), always clears the state cookie (`:39-43`), and returns to `/mail/calendar?calendarConnected=<provider>`.
- Disconnect: `removeCalendarConnection` server action (`apps/webmail/lib/calendar-connection-actions.ts:12-22`) — ownership enforced in the service.

### Invite cards + RSVP (reading surfaces)
- `apps/webmail/lib/calendar-invite.ts` — server-only helpers: `isCalendarInvite` detects `text/calendar` / `application/ics` / `*.ics` (`:42-45`); `buildInviteVM` parses ics into a card VM using the *same* RFC 5545 parser as the service ("no drift", `:5-9`); `invitesForAttachments` builds cards for every calendar attachment, **deduping by event UID** because providers attach the same invite twice (`:140-155`); `overlayStoredResponse` overlays the viewer's stored partstat from their calendar over the immutable `.ics` (`:113-126`), fed by `CalendarService.findByUid`.
- `respondToInvite` (`apps/webmail/lib/calendar-invite-actions.ts:26-55`) — the RSVP action: session-gated; looks the attachment up on the message; **re-reads the `.ics` bytes server-side from the blob store, never trusting a client-sent payload** (`:36-43`); calls `platform.calendar.respondToInvitation(platform.calendarId, actor.email, ics, partstat)` (`:46`); increments the `calendar_invite_rsvp_total` metric; revalidates the thread and the calendar.

### The reminder pump and iMIP transport (`apps/webmail/lib/platform.ts`)
- **`MailboxImip`** (`:165-193`) implements `ImipPort` over real mail: resolves the sender from the request session (`currentEmail()`), no-ops with no session or empty recipients (`:169-170`), stores the ics as a `text/calendar; method=<METHOD>` attachment blob (`:171-185`), and sends via `mailboxFor(email).service.sendComposed` (`:186-192`) — so REQUEST/REPLY/CANCEL genuinely reach the counterpart.
- **`ReminderEmailNotifier`** (`:228-252`) implements `NotificationPort`: email channel only (`in_app`/`push` ignored, `:230`); skips events already over (`:231`) so a restart never emails about the past; delivers **directly into the organizer's own inbox** via `mailboxFor(to).service.receive` (`:244-250`) — no SMTP round-trip, works with no session, from the background pump; unique `messageIdHeader` per firing (`:249`).
- **The pump** (`:313-316`): a single `setInterval` calling `cal.service.fireDueReminders(['email'])` every 60 s, memoized on `globalThis` across HMR reloads, `unref()`d so it never holds the process open. Boot-time reminder re-registration from persisted events at `:321-341` (§5).

### Chat `/calendar` mention → event + reminder
`apps/webmail/app/mail/chats/actions.ts`: the composer's `/calendar` slash command attaches a `calendarMention` to the send. `parseCalendarMention` (`:80-94`) validates the client-supplied instants (max 31-day span, 200-char label). `createMentionEvent` (`:120-149`) creates an event on the **sender's own** calendar (`platform.calendarId`), title derived from the message's first meaningful line with the `📅 <label>` token stripped (`:101-112`), description "Created from your chat message in #channel", and `reminderMinutes` of `[10]` for timed mentions or `[-540]` for all-day ones — a negative offset lands the reminder email at 09:00 local on the event day since reminders fire at `start − minutes` (`:68-74`). Event failure never fails the already-sent chat message (`:156-158`, `:182-187`).

### Demo seed
`ensureSeeded` (`platform.ts:674-820`) seeds a recurring "Team standup" (weekly BYDAY, reminder 10 min) and a "Roadmap review" with an attendee (`:803-819`), plus an inbound Google-style REQUEST `.ics` email so the invite card + RSVP flow is visible (`:724-764`).

---

## 7. Tests & enforced invariants

`tests/unit/calendar.test.ts` (374 lines):
- Weekly BYDAY + COUNT expansion, exact instants (`:19-29`).
- EXDATE removal (`:31-44`).
- **DST stability**: weekly rule crossing US DST start 2026-03-08 keeps `getUTCHours() === 12` for every occurrence (`:46-55`).
- iCalendar round-trip with METHOD, escaped text (`;` in summary), attendees, RRULE (`:58-80`).
- invite → REQUEST captured, rsvp → partstat stored + REPLY captured (`:82-100`).
- `findFreeSlots` picks the first free hour (`:102-114`).
- Resource double-booking rejected with `/already booked/` (`:116-141`).
- Delegation: stranger cannot share, owner can, grant readable back (`:143-160`).
- Reminders: none due before fireAt, 1 fired after `FakeClock.advance`, 3 notifications across 3 channels (`:162-180`).
- Optional fields pass-through (`:182-199`).
- updateEvent scope `'all'`: in-place, sequence+1, series still expands ×5 with the new summary (`:201-231`).
- updateEvent scope `'single'`: new id, no rrule, master EXDATE added, 4+1 occurrences, exactly one on the split day with the override summary (`:233-271`); `occurrenceStart` required (`:273-287`).
- deleteEvent scopes (`:289-317`).
- `FileCalendarRepo` round-trip across instances — Dates revive as `Date`, exDates included; empty when file absent (`:332-374`).

`tests/unit/invitation.test.ts` (136 lines) — against a real Google-format fixture (`:12-30`):
- `TZID=Asia/Kolkata 11:00` resolves to `05:30Z` (`:33-39`) — exercises `zonedWallTimeToInstant`.
- DESCRIPTION, organizer CN, attendee CN + partstat captured (`:41-50`); `VALUE=DATE` → allDay (`:52-66`).
- respondToInvitation: import + RSVP recorded + REPLY to organizer (`:70-90`); **case-insensitive responder match produces no duplicate row** (`:92-106`); `findByUid` behaviour (`:108-119`); **upsert-by-UID dedupe on second response** (`:121-135`).

`tests/unit/caldav-sync.test.ts` — up-to-date on ctag match; changed/removed/newCtag delta; capability advertisement (`:13-36`).

`tests/unit/external-calendar.test.ts` — provider configured-status listing (`:58-67`); beginConnect throws `ConnectorNotConfiguredError` when unconfigured, returns consent URL otherwise (`:69-79`); completeConnect persists + cycles colours (`:81-102`); removeConnection ownership (`:104-117`); overlay stamps `connectionId` (`:119-143`); **failing pull → `status: 'error'`, no throw, empty overlay** (`:145-160`); real Google connector consent-URL parameters (`:164-175`); `connectorsFromEnv({})` yields unconfigured connectors that throw (`:177-184`).

Enforced invariants summarized: end > start; RRULE validity on every write path; EXDATE-by-instant; DST-stable expansion; upsert-by-UID; case-insensitive RSVP matching; permission ladder on share/cancel; overlap-free resource bookings (single-process); reminder fire-once; per-connection overlay isolation; ownership on connection removal.

---

## 8. Risks / gaps

1. **Resource booking is not atomic** (`calendar-service.ts:443-455`). The overlap check and `putBooking` are separate awaits with no lock/CAS; two concurrent `createEvent` calls for the same room can both pass the check. Safe only under the single-writer assumption the file store already makes (`file-store.ts:16-17`). The `:432` comment overstates it as "atomic".
2. **Durable calendar + `SequentialIds` id collision.** `createCalendar` defaults `ids` to `SequentialIds`; a restart reset the counter so `evt-1` collided with a persisted `evt-1`, silently overwriting it via `putEvent` upsert — ✅ FIXED (2026-08-04): the package now exports a UUID-based `RandomIds` (`adapters/outbound/in-memory.ts:33`, re-exported from `@email-platform/calendar`) and the webmail composition wires it whenever the durable repo is injected (`createCalendar({ repo: calRepo, ids: new CalendarRandomIds() })`, `apps/webmail/lib/platform.ts:307-313`); regression test `tests/unit/id-uniqueness.test.ts`. Calendar now follows the same File-repo⇒RandomIds pairing as mailbox/chat/tasks.
3. **Empty `externalSharingAllowed` guard** (`calendar-service.ts:417-419`). The policy flag is read but the branch body is only a comment — external-domain sharing restrictions are a dead stub; `share` behaves identically regardless of policy.
4. **Free/busy ignores recurrence** (`calendar-service.ts:386-397`). `freeBusy` uses each event's stored `start`/`end`; a weekly meeting contributes only its first instance, so `suggestSlots` can propose times that collide with later occurrences.
5. **Reminders don't reschedule on update** — `scheduleReminders` is called only from `createEvent` (`:114`); `updateEvent` never touches reminders, so editing `reminderMinutes` or moving `start` has no reminder effect until the next process boot re-registration (`apps/webmail/lib/platform.ts:321-341`). Cancelled events keep their reminder rows too (harmless — `fireDueReminders` skips missing events, `:474`).
6. **Resources/bookings/grants transient with no re-registration path in webmail** — the `FileCalendarRepo` contract says "the platform re-registers at boot" (`file-store.ts:161-164`) but webmail re-registers reminders only; no callers of `registerResource`/`share` exist in the app, so SYS-CAL-004/005 state evaporates per process.
7. **Day/Month views are placeholders** — "Coming soon — switch back to Week" (`apps/webmail/app/mail/calendar/calendar-view.tsx:218-225`).
8. **`sendInvite` doc-comment is stale / capture-only in default composition** (`apps/webmail/app/mail/calendar/actions.ts:124-128`). With `createCalendar()` defaults, `invite()` reaches only `CapturingImip`; in webmail it goes through `MailboxImip`, which does send real mail — but delivery still depends on a live request session (`platform.ts:169-170` no-ops without one) and on the outbound port's deliverability.
9. **Outlook date `Z`-append fragility** (`oauth-connectors.ts:115-116`). Graph `calendarView` start/end are parsed as `new Date(dateTime + 'Z')` — correct only while Graph returns UTC (its default); a `Prefer: outlook.timezone` header or API change would silently shift every overlay event, and a missing value yields `new Date('Z')` = Invalid Date.
10. **`zonedWallTimeToInstant` DST-gap edge** — self-documented (`icalendar.ts:59-61`): wall times inside a spring-forward gap resolve slightly off; acceptable for invite parsing but worth knowing.
11. **`rsvp` mutates in place** (`calendar-service.ts:280`) against the service's own immutability rule (`:143`); with the in-memory repo the live stored object is modified even if `putEvent` later failed.
12. **`JsonKeyedStore` is near-duplicated** across calendar (`file-store.ts:20-88`), tasks and identity-directory — three copies of the same durability contract drifting independently; candidate for extraction into a shared package.
