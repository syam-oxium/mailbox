import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Persists the session token in the platform secure store
/// (iOS Keychain / Android Keystore-backed EncryptedSharedPreferences).
class TokenStorage {
  static const _tokenKey = 'grovia.auth.token';

  final FlutterSecureStorage _storage;

  TokenStorage([FlutterSecureStorage? storage])
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
            );

  Future<String?> readToken() => _storage.read(key: _tokenKey);

  Future<void> writeToken(String token) =>
      _storage.write(key: _tokenKey, value: token);

  Future<void> clear() => _storage.delete(key: _tokenKey);
}
