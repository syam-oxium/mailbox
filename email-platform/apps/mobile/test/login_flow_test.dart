import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grovia_mail/data/models/account.dart';
import 'package:grovia_mail/data/repositories/auth_repository.dart';
import 'package:grovia_mail/features/auth/login_screen.dart';
import 'package:grovia_mail/state/auth_controller.dart';
import 'package:grovia_mail/state/providers.dart';

/// In-memory auth repo so the widget test avoids the secure-storage plugin.
class _FakeAuthRepository implements AuthRepository {
  Account? _account;

  @override
  Future<Account> login({
    required String email,
    required String password,
  }) async {
    _account = Account(id: 'me', email: email.trim(), displayName: 'Test');
    return _account!;
  }

  @override
  Future<void> logout() async => _account = null;

  @override
  Future<Account?> currentAccount() async => _account;
}

void main() {
  testWidgets('login form renders and authenticates on submit', (tester) async {
    final container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(_FakeAuthRepository()),
      ],
    );
    addTearDown(container.dispose);

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: const MaterialApp(home: LoginScreen()),
      ),
    );
    await tester.pumpAndSettle();

    // Renders the sign-in form.
    expect(find.text('Sign in to Grovia Mail'), findsOneWidget);
    expect(find.text('Sign in'), findsOneWidget);

    // Fields are prefilled for demo mode; tap Sign in.
    await tester.tap(find.text('Sign in'));
    await tester.pumpAndSettle();

    expect(
      container.read(authControllerProvider).status,
      AuthStatus.authenticated,
    );
  });
}
