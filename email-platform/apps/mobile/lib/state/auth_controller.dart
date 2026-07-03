import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/api/api_exception.dart';
import '../data/models/account.dart';
import 'providers.dart';

enum AuthStatus { unknown, authenticated, unauthenticated }

/// Immutable snapshot of the session.
@immutable
class AuthState {
  final AuthStatus status;
  final Account? account;
  final bool busy;
  final String? error;

  const AuthState({
    this.status = AuthStatus.unknown,
    this.account,
    this.busy = false,
    this.error,
  });

  AuthState copyWith({
    AuthStatus? status,
    Account? account,
    bool? busy,
    String? error,
  }) =>
      AuthState(
        status: status ?? this.status,
        account: account ?? this.account,
        busy: busy ?? this.busy,
        error: error,
      );
}

final authControllerProvider =
    NotifierProvider<AuthController, AuthState>(AuthController.new);

/// Owns the session lifecycle: bootstrap from stored token, login, logout.
class AuthController extends Notifier<AuthState> {
  @override
  AuthState build() {
    _bootstrap();
    return const AuthState();
  }

  Future<void> _bootstrap() async {
    try {
      final account = await ref.read(authRepositoryProvider).currentAccount();
      state = account != null
          ? AuthState(status: AuthStatus.authenticated, account: account)
          : const AuthState(status: AuthStatus.unauthenticated);
    } catch (_) {
      state = const AuthState(status: AuthStatus.unauthenticated);
    }
  }

  Future<void> login({required String email, required String password}) async {
    state = state.copyWith(busy: true, error: null);
    try {
      final account = await ref
          .read(authRepositoryProvider)
          .login(email: email, password: password);
      state = AuthState(status: AuthStatus.authenticated, account: account);
    } on ApiException catch (e) {
      state = state.copyWith(
        busy: false,
        status: AuthStatus.unauthenticated,
        error: e.message,
      );
    } catch (_) {
      state = state.copyWith(
        busy: false,
        status: AuthStatus.unauthenticated,
        error: 'Something went wrong. Please try again.',
      );
    }
  }

  Future<void> logout() async {
    await ref.read(authRepositoryProvider).logout();
    // Drop any cached mailbox data so the next session starts clean.
    ref.invalidate(foldersProvider);
    ref.invalidate(messagesProvider);
    ref.invalidate(threadProvider);
    state = const AuthState(status: AuthStatus.unauthenticated);
  }
}
