import '../api/api_exception.dart';
import '../models/account.dart';
import '../storage/token_storage.dart';
import 'auth_repository.dart';
import 'mock_data.dart';

/// Offline auth: accepts any well-formed credentials and persists a fake token.
class MockAuthRepository implements AuthRepository {
  final TokenStorage _tokens;

  /// When true, [currentAccount] returns a session without a stored token —
  /// used by demo/preview builds to start signed in.
  final bool autoLogin;

  MockAuthRepository(this._tokens, {this.autoLogin = false});

  @override
  Future<Account> login({
    required String email,
    required String password,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 350));
    final trimmed = email.trim();
    if (trimmed.isEmpty || !trimmed.contains('@')) {
      throw const ApiException(
        code: 'VALIDATION',
        message: 'Enter a valid email address.',
      );
    }
    if (password.isEmpty) {
      throw const ApiException(
        code: 'VALIDATION',
        message: 'Enter your password.',
      );
    }
    await _tokens.writeToken('mock-session-token');
    final name = trimmed.split('@').first;
    return Account(
      id: 'me',
      email: trimmed,
      displayName: name.isEmpty ? 'You' : name[0].toUpperCase() + name.substring(1),
    );
  }

  @override
  Future<void> logout() => _tokens.clear();

  @override
  Future<Account?> currentAccount() async {
    if (autoLogin) return MockData.account;
    final token = await _tokens.readToken();
    return token == null ? null : MockData.account;
  }
}
