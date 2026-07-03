import '../api/api_client.dart';
import '../models/account.dart';
import '../storage/token_storage.dart';
import 'auth_repository.dart';

/// Real auth against the gateway.
///
/// Expected endpoints (to be implemented on the gateway):
///   POST /auth/login  -> { "token": "...", "account": { id, email, displayName } }
///   GET  /whoami      -> { userId, roles }   (already exists)
class HttpAuthRepository implements AuthRepository {
  final ApiClient _api;
  final TokenStorage _tokens;

  HttpAuthRepository(this._api, this._tokens);

  @override
  Future<Account> login({
    required String email,
    required String password,
  }) async {
    final data = await _api.postJson('/auth/login', body: {
      'email': email.trim(),
      'password': password,
    });
    final token = data['token'] as String?;
    if (token != null && token.isNotEmpty) {
      await _tokens.writeToken(token);
    }
    final account = data['account'];
    if (account is Map<String, dynamic>) {
      return Account.fromJson(account);
    }
    return Account.fromJson({'email': email.trim()});
  }

  @override
  Future<void> logout() => _tokens.clear();

  @override
  Future<Account?> currentAccount() async {
    final token = await _tokens.readToken();
    if (token == null || token.isEmpty) return null;
    try {
      final data = await _api.getJson('/whoami');
      return Account.fromJson(data);
    } catch (_) {
      // Token invalid/expired — treat as signed out.
      await _tokens.clear();
      return null;
    }
  }
}
