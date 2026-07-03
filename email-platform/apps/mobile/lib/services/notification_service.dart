import 'package:flutter/foundation.dart';

import '../data/models/message.dart';

/// Boundary for new-mail notifications.
///
/// v1 ships a safe no-op/logging implementation so the app builds and runs
/// without Firebase. To enable real push:
///   1. Add `firebase_messaging` + `flutter_local_notifications`.
///   2. Configure APNs (iOS) and an FCM sender (Android) in the platform
///      projects, and register the device token with the gateway.
///   3. Provide a `PushNotificationService` implementing this interface and
///      swap it in via [notificationServiceProvider].
abstract interface class NotificationService {
  /// Requests permission and prepares channels. Safe to call more than once.
  Future<void> initialize();

  /// Surfaces a local notification for a newly-received message.
  Future<void> showNewMail(Message message);
}

/// Default implementation: logs to the console in debug, does nothing in
/// release. Keeps the app buildable with zero native push configuration.
class LoggingNotificationService implements NotificationService {
  const LoggingNotificationService();

  @override
  Future<void> initialize() async {
    if (kDebugMode) {
      debugPrint('[notifications] initialized (logging stub)');
    }
  }

  @override
  Future<void> showNewMail(Message message) async {
    if (kDebugMode) {
      debugPrint(
        '[notifications] New mail from ${message.from.displayName}: '
        '${message.subject}',
      );
    }
  }
}
