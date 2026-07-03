import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';

/// Accent colors (iOS system palette). Named `GroviaColors` for continuity;
/// values follow Apple's Human Interface guidelines.
class GroviaColors {
  const GroviaColors._();

  static const Color primary = Color(0xFF007AFF); // systemBlue (light)
  static const Color primaryDark = Color(0xFF0A84FF); // systemBlue (dark)
  static const Color danger = Color(0xFFFF3B30); // systemRed
  static const Color warning = Color(0xFFFF9500); // systemOrange (flags)
  static const Color success = Color(0xFF34C759); // systemGreen
  static const Color purple = Color(0xFF5856D6); // quoted reply bar
}

/// Brightness-resolved iOS surface/label/separator colors. Use
/// `AppColors.of(context)` in widgets.
class AppColors {
  final Color background; // primary screen background
  final Color groupedBackground; // systemGroupedBackground
  final Color card; // secondarySystemGroupedBackground
  final Color label; // primary text
  final Color secondaryLabel; // muted text
  final Color tertiaryLabel; // very muted (placeholders)
  final Color separator; // hairline row separators
  final Color fill; // chips / search field background
  final Color blue;

  const AppColors({
    required this.background,
    required this.groupedBackground,
    required this.card,
    required this.label,
    required this.secondaryLabel,
    required this.tertiaryLabel,
    required this.separator,
    required this.fill,
    required this.blue,
  });

  static const light = AppColors(
    background: Color(0xFFFFFFFF),
    groupedBackground: Color(0xFFF2F2F7),
    card: Color(0xFFFFFFFF),
    label: Color(0xFF000000),
    secondaryLabel: Color(0xFF8E8E93),
    tertiaryLabel: Color(0xFFC7C7CC),
    separator: Color(0xFFE4E4E6),
    fill: Color(0xFFE9E9EB),
    blue: GroviaColors.primary,
  );

  static const dark = AppColors(
    background: Color(0xFF000000),
    groupedBackground: Color(0xFF000000),
    card: Color(0xFF1C1C1E),
    label: Color(0xFFFFFFFF),
    secondaryLabel: Color(0xFF98989F),
    tertiaryLabel: Color(0xFF48484A),
    separator: Color(0xFF38383A),
    fill: Color(0xFF1C1C1E),
    blue: GroviaColors.primaryDark,
  );

  static AppColors of(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? dark : light;
}

/// Builds the app's light and dark themes in the iOS idiom (system font,
/// blue accent, grouped backgrounds).
class AppTheme {
  const AppTheme._();

  static ThemeData light() => _build(AppColors.light, Brightness.light);
  static ThemeData dark() => _build(AppColors.dark, Brightness.dark);

  static ThemeData _build(AppColors c, Brightness brightness) {
    final scheme = ColorScheme.fromSeed(
      seedColor: c.blue,
      brightness: brightness,
    ).copyWith(
      primary: c.blue,
      surface: c.background,
      error: GroviaColors.danger,
    );

    final typography = brightness == Brightness.dark
        ? Typography.whiteCupertino
        : Typography.blackCupertino;

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: c.background,
      dividerColor: c.separator,
      splashFactory: NoSplash.splashFactory,
      highlightColor: Colors.transparent,
      textTheme: typography,
      appBarTheme: AppBarTheme(
        backgroundColor: c.background,
        foregroundColor: c.label,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: true,
        titleTextStyle: TextStyle(
          color: c.label,
          fontSize: 17,
          fontWeight: FontWeight.w600,
        ),
      ),
      cupertinoOverrideTheme: CupertinoThemeData(
        primaryColor: c.blue,
        brightness: brightness,
      ),
    );
  }
}
