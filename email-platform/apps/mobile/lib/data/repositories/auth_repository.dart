import '../models/account.dart';

/// Authentication boundary. Implementations must persist/clear the session
/// token so [currentAccount] can restore a session on cold start.
abstract interface class AuthRepository {
  /// Signs in and persists the session. Throws [ApiException] on failure.
  Future<Account> login({required String email, required String password});

  /// Clears the persisted session.
  Future<void> logout();

  /// Returns the signed-in account if a valid session exists, else null.
  Future<Account?> currentAccount();
}
