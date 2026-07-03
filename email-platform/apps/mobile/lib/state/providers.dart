import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/config.dart';
import '../data/api/api_client.dart';
import '../data/models/email_address.dart';
import '../data/models/folder.dart';
import '../data/models/message.dart';
import '../data/models/thread.dart';
import '../data/repositories/auth_repository.dart';
import '../data/repositories/http_auth_repository.dart';
import '../data/repositories/http_mail_repository.dart';
import '../data/repositories/mail_repository.dart';
import '../data/repositories/mock_auth_repository.dart';
import '../data/repositories/mock_mail_repository.dart';
import '../data/storage/token_storage.dart';
import '../services/notification_service.dart';

/// App configuration (mock vs live, base URL) — overridable with --dart-define.
final appConfigProvider = Provider<AppConfig>((ref) => AppConfig.fromEnvironment);

final tokenStorageProvider = Provider<TokenStorage>((ref) => TokenStorage());

final apiClientProvider = Provider<ApiClient>((ref) {
  final config = ref.watch(appConfigProvider);
  return ApiClient(
    baseUrl: config.apiBaseUrl,
    tokens: ref.watch(tokenStorageProvider),
    clientId: 'grovia-mobile',
  );
});

/// Auth repository — mock or HTTP depending on [AppConfig.useMockData].
final authRepositoryProvider = Provider<AuthRepository>((ref) {
  final config = ref.watch(appConfigProvider);
  final tokens = ref.watch(tokenStorageProvider);
  if (config.useMockData) {
    return MockAuthRepository(tokens, autoLogin: config.demoAutoLogin);
  }
  return HttpAuthRepository(ref.watch(apiClientProvider), tokens);
});

/// Mail repository — mock or HTTP depending on [AppConfig.useMockData].
final mailRepositoryProvider = Provider<MailRepository>((ref) {
  final config = ref.watch(appConfigProvider);
  if (config.useMockData) return MockMailRepository();
  return HttpMailRepository(ref.watch(apiClientProvider));
});

final notificationServiceProvider =
    Provider<NotificationService>((ref) => const LoggingNotificationService());

// --- Read models -----------------------------------------------------------

final foldersProvider = FutureProvider<List<Folder>>(
  (ref) => ref.watch(mailRepositoryProvider).folders(),
);

final messagesProvider = FutureProvider.family<List<Message>, String>(
  (ref, folderId) => ref.watch(mailRepositoryProvider).messages(folderId),
);

final threadProvider = FutureProvider.family<Thread, String>(
  (ref, threadId) => ref.watch(mailRepositoryProvider).thread(threadId),
);

final contactsProvider = FutureProvider<List<EmailAddress>>(
  (ref) => ref.watch(mailRepositoryProvider).contacts(),
);
