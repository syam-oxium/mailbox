import 'package:flutter/foundation.dart';

/// Runtime configuration for the app.
///
/// Values can be overridden at build time with `--dart-define`, e.g.:
///   flutter run --dart-define=USE_MOCK=false \
///               --dart-define=API_BASE_URL=https://api.grovia.example
@immutable
class AppConfig {
  final String appName;
  final String apiBaseUrl;

  /// When true the app runs entirely against in-memory fixtures (no backend
  /// required). Default true until the gateway exposes the mail endpoints.
  final bool useMockData;

  /// Demo/preview convenience: start already signed in (mock mode only).
  /// Off by default; enable with `--dart-define=DEMO_AUTOLOGIN=true`.
  final bool demoAutoLogin;

  const AppConfig({
    this.appName = 'Grovia Mail',
    this.apiBaseUrl = 'http://localhost:8080',
    this.useMockData = true,
    this.demoAutoLogin = false,
  });

  static const AppConfig fromEnvironment = AppConfig(
    apiBaseUrl: String.fromEnvironment(
      'API_BASE_URL',
      defaultValue: 'http://localhost:8080',
    ),
    useMockData: bool.fromEnvironment('USE_MOCK', defaultValue: true),
    demoAutoLogin: bool.fromEnvironment('DEMO_AUTOLOGIN', defaultValue: false),
  );
}
