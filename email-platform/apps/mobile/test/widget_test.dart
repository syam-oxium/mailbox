import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grovia_mail/core/theme.dart';

void main() {
  group('AppTheme', () {
    test('builds light and dark themes with the Grovia primary', () {
      final light = AppTheme.light();
      final dark = AppTheme.dark();

      expect(light.brightness, Brightness.light);
      expect(dark.brightness, Brightness.dark);
      expect(light.colorScheme.primary, GroviaColors.primary);
      expect(dark.colorScheme.primary, GroviaColors.primaryDark);
    });

    testWidgets('primary theme renders a MaterialApp', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: const Scaffold(body: Text('Grovia')),
        ),
      );
      expect(find.text('Grovia'), findsOneWidget);
    });
  });
}
