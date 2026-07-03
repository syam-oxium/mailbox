import 'package:flutter/material.dart';

/// Grovia brand palette, mirrored from the webmail design system
/// (globals.css `--primary: 210 77% 46%`).
class GroviaColors {
  const GroviaColors._();

  static const Color primary = Color(0xFF1B75D0); // hsl(210 77% 46%)
  static const Color primaryDark = Color(0xFF1667B8);
  static const Color danger = Color(0xFFDC2626);
  static const Color success = Color(0xFF16A34A);
  static const Color warning = Color(0xFFD97706);

  // Light surfaces
  static const Color lightBg = Color(0xFFFFFFFF);
  static const Color lightSurface = Color(0xFFFAFAF7); // sidebar-background
  static const Color lightMuted = Color(0xFFF5F4F0);
  static const Color lightBorder = Color(0xFFE7E6E1);
  static const Color lightText = Color(0xFF35332F);
  static const Color lightSubtle = Color(0xFF6B6863);

  // Dark surfaces
  static const Color darkBg = Color(0xFF1C1C1C);
  static const Color darkSurface = Color(0xFF171717);
  static const Color darkMuted = Color(0xFF2A2A2A);
  static const Color darkBorder = Color(0xFF383838);
  static const Color darkText = Color(0xFFD6D5D1);
  static const Color darkSubtle = Color(0xFF9A9A9A);
}

/// Builds the app's light and dark themes from the Grovia palette.
class AppTheme {
  const AppTheme._();

  static ThemeData light() => _build(Brightness.light);
  static ThemeData dark() => _build(Brightness.dark);

  static ThemeData _build(Brightness brightness) {
    final isDark = brightness == Brightness.dark;

    final scheme = ColorScheme.fromSeed(
      seedColor: GroviaColors.primary,
      brightness: brightness,
    ).copyWith(
      primary: GroviaColors.primary,
      surface: isDark ? GroviaColors.darkBg : GroviaColors.lightBg,
      error: GroviaColors.danger,
    );

    final borderColor = isDark ? GroviaColors.darkBorder : GroviaColors.lightBorder;

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor:
          isDark ? GroviaColors.darkBg : GroviaColors.lightBg,
      dividerColor: borderColor,
      appBarTheme: AppBarTheme(
        backgroundColor: isDark ? GroviaColors.darkBg : GroviaColors.lightBg,
        foregroundColor: isDark ? GroviaColors.darkText : GroviaColors.lightText,
        elevation: 0,
        scrolledUnderElevation: 0.5,
        centerTitle: false,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: isDark ? GroviaColors.darkMuted : GroviaColors.lightMuted,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: borderColor),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: borderColor),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: GroviaColors.primary, width: 1.6),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: GroviaColors.primary,
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(50),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10),
          ),
        ),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: GroviaColors.primary,
        foregroundColor: Colors.white,
      ),
      listTileTheme: const ListTileThemeData(
        iconColor: GroviaColors.primary,
      ),
    );
  }
}
