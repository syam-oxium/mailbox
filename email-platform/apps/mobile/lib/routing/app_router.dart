import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/auth/login_screen.dart';
import '../features/mail/mailboxes_screen.dart';
import '../features/mail/message_list_screen.dart';
import '../features/mail/reading_screen.dart';
import '../state/auth_controller.dart';

/// The app router. Redirects are driven by [authControllerProvider]; the
/// [ValueNotifier] bridges Riverpod state changes to go_router's refresh.
final routerProvider = Provider<GoRouter>((ref) {
  final refresh = ValueNotifier<int>(0);
  ref.listen(authControllerProvider.select((s) => s.status), (_, _) {
    refresh.value++;
  });
  ref.onDispose(refresh.dispose);

  return GoRouter(
    initialLocation: '/',
    refreshListenable: refresh,
    redirect: (context, state) {
      final status = ref.read(authControllerProvider).status;
      final loc = state.matchedLocation;
      final atSplash = loc == '/';
      final atLogin = loc == '/login';

      if (status == AuthStatus.unknown) {
        return atSplash ? null : '/';
      }
      if (status == AuthStatus.unauthenticated) {
        return atLogin ? null : '/login';
      }
      if (atLogin || atSplash) return '/mailboxes';
      return null;
    },
    routes: [
      GoRoute(path: '/', builder: (_, _) => const _Splash()),
      GoRoute(path: '/login', builder: (_, _) => const LoginScreen()),
      GoRoute(
        path: '/mailboxes',
        builder: (_, _) => const MailboxesScreen(),
      ),
      GoRoute(
        path: '/folder/:folderId',
        builder: (context, state) => MessageListScreen(
          folderId: state.pathParameters['folderId'] ?? 'inbox',
        ),
      ),
      GoRoute(
        path: '/thread/:threadId',
        builder: (context, state) => ReadingScreen(
          threadId: state.pathParameters['threadId']!,
        ),
      ),
    ],
  );
});

class _Splash extends StatelessWidget {
  const _Splash();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(child: CircularProgressIndicator()),
    );
  }
}
