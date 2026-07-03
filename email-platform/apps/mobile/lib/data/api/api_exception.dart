/// Uniform error surfaced by the data layer.
///
/// Mirrors the gateway's error envelope `{ code, message }` so UI code can
/// switch on [code] (e.g. `AUTH_REQUIRED`, `RATE_LIMITED`).
class ApiException implements Exception {
  final String code;
  final String message;
  final int? statusCode;

  const ApiException({
    required this.code,
    required this.message,
    this.statusCode,
  });

  factory ApiException.network([String? detail]) => ApiException(
        code: 'NETWORK',
        message: detail ?? 'Could not reach the server. Check your connection.',
      );

  bool get isAuth => code == 'AUTH_REQUIRED' || statusCode == 401;

  @override
  String toString() => 'ApiException($code, $statusCode): $message';
}
