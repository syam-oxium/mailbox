# apps/mobile — Deep Dive

> "Grovia Mail": a Flutter (Dart SDK ^3.12.2) iOS/Android email client styled after Apple Mail, built against the platform's api-gateway HTTP contract. Stack: Riverpod (state/DI) + Dio (HTTP) + go_router (navigation) + flutter_secure_storage (token) + flutter_slidable (swipe rows) + flutter_quill (compose rich text) + intl (`pubspec.yaml:16-40`). Currently ships **mock-mode by default** — the UI runs fully against in-memory fixtures until the gateway exposes the mail endpoints.

All paths relative to `email-platform/apps/mobile/`. Layering is clean-architecture-lite: `lib/core` (config/theme/formatting) → `lib/data` (api, models, repositories, storage) → `lib/state` (providers, auth controller) → `lib/routing` → `lib/features` (screens) → `lib/widgets` (shared UI).

---

## 1. Composition root / wiring — Riverpod DI graph + mock/http switch

### 1.1 `AppConfig` — the `--dart-define` switchboard

`lib/core/config.dart:8-36`:

| Key | Default | Meaning |
|---|---|---|
| `API_BASE_URL` | `http://localhost:8080` | Gateway origin. |
| `USE_MOCK` | **`true`** | When true the app runs entirely against in-memory fixtures — "Default true until the gateway exposes the mail endpoints" (`:13-15`). |
| `DEMO_AUTOLOGIN` | `false` | Mock-mode-only convenience: start already signed in (`:17-19`). |

`AppConfig.fromEnvironment` (`:28-35`) is `const`-constructed from `String.fromEnvironment`/`bool.fromEnvironment`, i.e. baked at build time (`flutter run --dart-define=USE_MOCK=false --dart-define=API_BASE_URL=…`).

### 1.2 Provider graph — `lib/state/providers.dart`

The whole DI graph is seven providers; **the mock/http switch is centralized in exactly two of them**, and every screen depends only on the abstract repository interfaces:

- `appConfigProvider` → `AppConfig.fromEnvironment` (`providers.dart:19`).
- `tokenStorageProvider` → `TokenStorage` (`:21`).
- `apiClientProvider` → `ApiClient(baseUrl, tokens, clientId: 'grovia-mobile')` (`:23-30`).
- `authRepositoryProvider` → `config.useMockData ? MockAuthRepository(tokens, autoLogin: config.demoAutoLogin) : HttpAuthRepository(apiClient, tokens)` (`:33-40`).
- `mailRepositoryProvider` → `config.useMockData ? MockMailRepository() : HttpMailRepository(apiClient)` (`:43-47`).
- `notificationServiceProvider` → `const LoggingNotificationService()` (`:49-50`) — the no-op/logging stub (§7).
- Read models (`:54-68`): `foldersProvider` (`FutureProvider<List<Folder>>`), `messagesProvider` (`FutureProvider.family<List<Message>, String folderId>`), `threadProvider` (`FutureProvider.family<Thread, String threadId>`), `contactsProvider` — all delegating to `mailRepositoryProvider`, so switching mock↔http changes every screen's data source with zero screen edits.

Session state: `authControllerProvider` = `NotifierProvider<AuthController, AuthState>` (`lib/state/auth_controller.dart:39-40`). `AuthState` is an `@immutable` snapshot `{ status: unknown|authenticated|unauthenticated, account, busy, error }` with `copyWith` (`:11-37`). `AuthController.build()` kicks off `_bootstrap()` (`:44-59`): asks the repository for `currentAccount()` (stored-token probe) and settles status; `login()` (`:61-81`) maps `ApiException.message` into UI-visible error state; `logout()` (`:83-90`) clears the token **and invalidates `foldersProvider`/`messagesProvider`/`threadProvider`** so the next session starts with no cached mailbox data.

### 1.3 `ApiClient` — the gateway conventions in one place

`lib/data/api/api_client.dart:10-90`, a thin Dio wrapper that encodes the gateway contract:

- `Authorization: Bearer <token>` injected on **every** request by an interceptor reading secure storage (`:27-37`).
- `x-client-id: grovia-mobile` header for per-client rate limiting (`:24`).
- 15 s connect / 20 s receive timeouts; `validateStatus < 300` (`:22-25`).
- Errors normalized to `ApiException` from the gateway's `{ code, message }` error shape, with `HTTP_<status>` fallback code and a network variant when there is no response (`:72-89`; `lib/data/api/api_exception.dart`).
- Helpers: `getJson`, `getList` (accepts either a bare JSON array **or** `{ items: [...] }`, `:46-53`), `postJson`.

### 1.4 Token storage

`lib/data/storage/token_storage.dart:5-22`: `FlutterSecureStorage` (iOS Keychain / Android Keystore-backed `EncryptedSharedPreferences`) under the single key `grovia.auth.token`; `readToken`/`writeToken`/`clear`.

### 1.5 Repository seam — interfaces, HTTP impls, mock impls

- **Interfaces**: `AuthRepository` (`login`, `logout`, `currentAccount` — `lib/data/repositories/auth_repository.dart`) and `MailRepository` (`folders`, `messages(folderId)`, `thread(threadId)`, `setRead`, `toggleStar`, `move`, `contacts`, `send(DraftMessage)` — `mail_repository.dart`).
- **HTTP impls** map the gateway contract (§3) 1:1: `HttpAuthRepository` (`http_auth_repository.dart:11-53`) writes the token on login and — key behavior — `currentAccount()` **clears the token on any `/whoami` failure** and returns null (invalid/expired ⇒ treated as signed out, `:41-52`); `HttpMailRepository` (`http_mail_repository.dart:20-79`) is a defensive `fromJson` mapping layer (`whereType<Map<String,dynamic>>()` filters malformed rows).
- **Mock impls**: `MockAuthRepository` (54 lines; 350 ms simulated latency, accepts the demo credentials, honors `autoLogin`) and `MockMailRepository` (114 lines; 250 ms `_latency` on every call `mock_mail_repository.dart:18-19`, mutations return **immutable `copyWith` copies**). Fixtures in `MockData` (`mock_data.dart`, 193 lines): account `you@grovia.app` (`:12-15`), 8 seeded messages across threads, 7 folders, 9 contacts, realistic senders (GitHub, teammates, external orgs).
- **Models** (`lib/data/models/`): `Account`, `EmailAddress`, `Folder`, `Message`, `Thread`, `Attachment`, `DraftMessage` — all `@immutable` with defensive `fromJson` (missing/mistyped fields fall back rather than throw).

---

## 2. Full route tree

`lib/main.dart` (9 lines) boots `ProviderScope(child: App)`; `lib/app.dart` builds `MaterialApp.router` with the theme (`lib/core/theme.dart`, Cupertino-flavoured Material) and `routerProvider`.

`routerProvider` (`lib/routing/app_router.dart:13-59`) — go_router with auth-driven redirects. A `ValueNotifier<int>` bumps on every `authControllerProvider.status` change and is handed to `refreshListenable`, bridging Riverpod → go_router re-evaluation (`:14-18`).

| Path | Screen | Notes |
|---|---|---|
| `/` | `_Splash` (`app_router.dart:61-70`) | Centered spinner while `AuthStatus.unknown` (bootstrap in flight). |
| `/login` | `LoginScreen` (`lib/features/auth/login_screen.dart`) | Email/password form, **pre-filled `you@grovia.app` / `password`** with a demo hint; error banner from `AuthState.error`. |
| `/mailboxes` | `MailboxesScreen` (`lib/features/mail/mailboxes_screen.dart`) | Apple-Mail "Mailboxes" root: `SliverAppBar.large`, folder list from `foldersProvider` with icons/tints from `folder_visuals.dart`, pull-to-refresh, compose FAB via `compose_launcher.dart`. |
| `/folder/:folderId` | `MessageListScreen` (`message_list_screen.dart`) | Message rows (`message_tile.dart`) with `flutter_slidable` swipe actions — Read/Flag (leading), Archive/Trash (trailing) → `setRead`/`toggleStar`/`move`; long-press sheet (`message_actions_sheet.dart`), move sheet (`move_sheet.dart`); defaults to `inbox` when the param is missing (`app_router.dart:47-49`). |
| `/thread/:threadId` | `ReadingScreen` (`reading_screen.dart`) | Reading view: `SelectableText` body, attachment tiles (`attachment_tile.dart`), reply/forward affordances into compose. |
| *(modal, not a route)* | `ComposeScreen` (`lib/features/compose/compose_screen.dart`) | Pushed full-screen: Quill editor, `RecipientField` with autocomplete against `contactsProvider`, `FormatPanel` toolbar; sends via `mailRepositoryProvider.send`. |

**Redirect matrix** (`app_router.dart:23-37`): status `unknown` → everything pinned to `/`; `unauthenticated` → everything pinned to `/login`; authenticated users at `/` or `/login` → `/mailboxes`; otherwise pass-through. There is no route-level deep-link guard beyond this (any authenticated path resolves).

**Server/client split**: not applicable — everything is client; the "server" is the gateway contract in §3.

---

## 3. API inventory — the api-gateway contract

There are no route handlers in this app; instead it *consumes* a contract the repositories document as **"to be implemented on the gateway"** (`http_auth_repository.dart:8-10`, `http_mail_repository.dart:11-19`):

| Endpoint | Verb | Used by | Request/response shape |
|---|---|---|---|
| `/auth/login` | POST | `HttpAuthRepository.login` | `{ email, password }` → `{ token, account: { id, email, displayName } }`; token → Keychain; missing `account` degrades to `Account(email)` (`http_auth_repository.dart:18-35`). |
| `/whoami` | GET | `currentAccount` bootstrap | → `{ userId, roles }` (noted as already existing on the gateway); any failure clears the stored token (`:41-52`). |
| `/folders` | GET | `folders()` | → `[Folder]` (or `{items:[…]}`). |
| `/folders/{id}/messages` | GET | `messages(folderId)` | → `[Message]`. |
| `/threads/{id}` | GET | `thread(threadId)` | → `Thread`. |
| `/messages/{id}/read` | POST | swipe/read actions | body `{ read: bool }` → `{}`. |
| `/messages/{id}/star` | POST | flag toggle | → `{ starred: bool }` (server-authoritative echo, `:55-58`). |
| `/messages/{id}/move` | POST | archive/trash/move | body `{ folderId }` → `{}`. |
| `/contacts` | GET | compose autocomplete | → `[EmailAddress]`. |
| `/messages` | POST | `send(DraftMessage)` | body `DraftMessage.toJson()` → created `Message`. |

Auth gating is uniform: Bearer token header via the Dio interceptor; there are no per-endpoint scopes on the client side. Error contract: `{ code, message }` → `ApiException` (§1.3).

---

## 4. Auth & session flow

1. **Bootstrap**: `AuthController.build()` fires `_bootstrap()` returning `AuthState(status: unknown)` immediately (`auth_controller.dart:44-48`); router pins to the `/` splash. `currentAccount()` either restores the session (mock: from stored fake token / `autoLogin`; http: `/whoami` with the stored Bearer) or lands `unauthenticated` → `/login`.
2. **Login**: `LoginScreen` → `authController.login(email, password)`; `busy` drives the button spinner; `ApiException.message` (or a generic fallback) surfaces inline (`:61-81`). Success flips status → router redirect to `/mailboxes`.
3. **Session storage**: token only, in platform secure storage (`grovia.auth.token`); no refresh-token flow, no expiry tracking client-side — expiry is discovered when `/whoami`/any call 401s, and `currentAccount` then clears the token (self-healing to signed-out).
4. **Logout**: clears the token, invalidates all mailbox read-model providers, sets `unauthenticated` (`:83-90`) → router bounces to `/login`.
5. There is no change-password, genesis, or public-signing surface in the mobile app; those remain web-only. Anti-enumeration is a server concern here — the client just displays the gateway's message.

---

## 5. Key UI flow — login → folders → thread → compose (against the contract)

1. **Login** (`/login`): pre-filled demo credentials; in mock mode `MockAuthRepository` accepts them after 350 ms; in http mode `POST /auth/login` stores the Bearer token. Redirect → `/mailboxes`.
2. **Folders** (`/mailboxes`): `foldersProvider` → `GET /folders` (or 7 mock folders); rows show unread counts + `folder_visuals` icons; pull-to-refresh invalidates the provider; tapping pushes `/folder/:id`.
3. **Message list** (`/folder/:folderId`): `messagesProvider(folderId)` → `GET /folders/{id}/messages`; `flutter_slidable` swipe actions call `setRead`/`toggleStar`/`move` (`POST /messages/{id}/read|star|move`) then refresh the affected providers; mock mode mutates its in-memory list immutably so the same refresh path works.
4. **Reading** (`/thread/:threadId`): `threadProvider(threadId)` → `GET /threads/{id}`; opening marks read; attachments render as tiles (metadata only in mock).
5. **Compose**: modal `ComposeScreen`; recipients autocomplete from `GET /contacts`; body edited in Quill; **on send the Quill document is flattened with `toPlainText()`** (`compose_screen.dart:83-94` — `body: _body.document.toPlainText().trimRight()`) into a `DraftMessage` → `POST /messages`. All formatting applied in the FormatPanel is **discarded at the wire** (§7).

---

## 6. Cross-boundary invariants

1. **The mock/http seam is two providers wide.** Only `authRepositoryProvider` and `mailRepositoryProvider` know about `USE_MOCK` (`providers.dart:33-47`); screens/widgets depend exclusively on the repository interfaces, so wiring the real gateway is a config flip plus gateway-side work — no UI changes.
2. **Contract in one place.** All gateway conventions (Bearer injection, `x-client-id`, `{code,message}` errors, `{items:[…]}` tolerance) live in `ApiClient`; the endpoint paths live only in the two Http repositories, each headed by the authoritative endpoint comment block (`http_mail_repository.dart:11-19`).
3. **Immutability discipline.** Models and `AuthState` are `@immutable` with `copyWith`; the mock repo returns fresh copies rather than mutating shared fixtures, matching how provider invalidation expects state to change.
4. **Defensive JSON boundary.** Every `fromJson` tolerates missing/mistyped fields and lists are `whereType`-filtered — a partially-broken gateway response degrades to fewer rows, not a crash.
5. **Token hygiene.** The token never appears outside `TokenStorage` + the Dio interceptor; a failed identity probe proactively clears it (`http_auth_repository.dart:47-51`).
6. **Naming/branding boundary.** The mobile app is branded "Grovia" (`grovia_mail`, `you@grovia.app`, `grovia-mobile`) while the web platform is "Threadmail" — the ids that cross the wire (`x-client-id`, token key) carry the Grovia names.

---

## 7. Risks / gaps

- **Mock-by-default ships.** `USE_MOCK` defaults `true` (`config.dart:33`); a build without dart-defines is a demo app. The real gateway endpoints are explicitly "to be implemented" — until then http mode 404s on everything but `/whoami`.
- **Rich text is discarded on send.** Compose offers Quill formatting but `send` transmits `toPlainText()` only (`compose_screen.dart:90`) — WYSIWYG is misleading and there is no HTML body path in `DraftMessage`.
- **Stub/dead files.** `thread_screen.dart` (2 lines), `mail_shell.dart` (3), `folder_drawer.dart` (3) are comment-only stubs kept "to avoid a dangling import" after the Apple-Mail navigation rewrite; `widgets/async_view.dart` and `widgets/empty_state.dart` are built but unused. **Stray duplicate**: `apps/mobile/apps/mobile/lib/core/theme.dart` — a nested accidental copy of `lib/core/theme.dart` (verified present; should be deleted).
- **Notifications are a logging stub.** `LoggingNotificationService` debug-prints in debug and no-ops in release (`notification_service.dart:24-43`); real push needs `firebase_messaging` + APNs/FCM setup + device-token registration per the in-file checklist (`:7-13`).
- **No-op affordances in the UI**: Edit/Select, filter, search, Remind, Mute, Print surfaces exist visually but do nothing yet.
- **No offline layer**: no local persistence of mail (all `FutureProvider` refetch); no retry/backoff beyond Dio timeouts; no pagination on message lists.
- **Auth is minimal**: no refresh tokens, no biometric gate on the stored token, no session-expiry UX besides silent sign-out; login error text comes straight from the server.
- **Send has no draft/outbox**: a failed `POST /messages` surfaces an error but the composed message is not persisted anywhere.
