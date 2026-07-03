# Grovia Mail — Mobile (iOS & Android)

A Flutter email client for the Grovia platform. v1 is a **core mail client**:
sign in, browse folders, read conversations, view attachments, and compose/send.

The app ships with an in-memory **mock backend** so it runs end-to-end today,
and an **HTTP implementation** already wired to the gateway's conventions for
when the mail endpoints land.

## Requirements

- Flutter 3.44+ (Dart 3.12+)
- iOS: Xcode 16+, CocoaPods (`sudo gem install cocoapods`)
- Android: Android SDK + an emulator or device

## Run

```bash
cd email-platform/apps/mobile
flutter pub get

# iOS simulator
open -a Simulator
flutter run -d ios

# Android emulator / device
flutter run -d android

# Web (used for quick UI verification)
flutter run -d chrome
```

Demo mode is on by default — **any email + password** signs you in.

### Point at the real backend

```bash
flutter run \
  --dart-define=USE_MOCK=false \
  --dart-define=API_BASE_URL=https://api.grovia.example
```

## Architecture

Clean, layered, and immutable — one concern per file.

```
lib/
  core/            theme (Grovia palette), config, date formatting
  data/
    models/        immutable domain models (Message, Thread, Folder, …)
    api/           Dio client + ApiException (gateway { code, message })
    storage/       secure token storage (Keychain / Keystore)
    repositories/  AuthRepository / MailRepository interfaces
                   + mock (offline) and http (live) implementations
  state/           Riverpod providers + AuthController
  routing/         go_router config (auth-gated)
  features/        auth · mail (list/thread) · compose
  services/        notification service (see below)
  widgets/         shared UI (avatar, async view, empty state)
```

- **State**: Riverpod. Reads are `FutureProvider`s; session is a `Notifier`.
- **Repository pattern**: UI depends only on interfaces, so mock ⇄ http is a
  one-line swap driven by `AppConfig.useMockData`.
- **Immutability**: models are `@immutable` with `copyWith`; mutations replace
  entries with new copies.

## Backend contract (to implement on the gateway)

The gateway currently exposes `/health` and `/whoami`. The live client
(`http_*_repository.dart`) expects these additional endpoints, all using the
existing `Authorization: Bearer <token>` + `{ code, message }` error envelope:

| Method & path                    | Returns                                   |
| -------------------------------- | ----------------------------------------- |
| `POST /auth/login`               | `{ token, account: { id, email, displayName } }` |
| `GET  /whoami`                   | `{ userId, roles }` *(exists)*            |
| `GET  /folders`                  | `[ Folder ]`                              |
| `GET  /folders/{id}/messages`    | `[ Message ]` (or `{ items: [...] }`)     |
| `GET  /threads/{id}`             | `Thread`                                  |
| `POST /messages/{id}/read`       | `{}` — body `{ read: bool }`              |
| `POST /messages/{id}/star`       | `{ starred: bool }`                       |
| `POST /messages`                 | `Message` — body `DraftMessage`           |

JSON shapes match the `fromJson` factories in `lib/data/models/`.

## Push notifications

`services/notification_service.dart` defines the boundary with a safe
logging default (no Firebase required to build). To enable real push:

1. Add `firebase_messaging` + `flutter_local_notifications`.
2. Configure APNs (iOS) and an FCM sender (Android); register the device token
   with the gateway.
3. Implement `NotificationService` and swap it in via
   `notificationServiceProvider`.

## Tests

```bash
flutter test        # unit (models) + integration (mock repo) + widget (login)
flutter analyze
```
