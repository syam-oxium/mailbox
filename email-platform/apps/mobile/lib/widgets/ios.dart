import 'package:flutter/material.dart';

import '../core/theme.dart';

/// The circular, slightly translucent glyph button used across Apple Mail's
/// nav bars and floating toolbars (e.g. ✕, ↑, ‹, ⋯).
class CircleGlyphButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback? onTap;
  final Color? foreground;
  final Color? background;
  final double size;
  final double iconSize;

  const CircleGlyphButton({
    super.key,
    required this.icon,
    required this.onTap,
    this.foreground,
    this.background,
    this.size = 36,
    this.iconSize = 20,
  });

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    final bg = background ??
        (Theme.of(context).brightness == Brightness.dark
            ? const Color(0xFF2C2C2E)
            : Colors.white);
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: bg,
          shape: BoxShape.circle,
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.08),
              blurRadius: 8,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Icon(
          icon,
          size: iconSize,
          color: onTap == null
              ? colors.tertiaryLabel
              : (foreground ?? colors.label),
        ),
      ),
    );
  }
}

/// The grey grabber shown at the top of a modal sheet.
class SheetHandle extends StatelessWidget {
  const SheetHandle({super.key});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Container(
        margin: const EdgeInsets.only(top: 6, bottom: 2),
        width: 36,
        height: 5,
        decoration: BoxDecoration(
          color: AppColors.of(context).tertiaryLabel,
          borderRadius: BorderRadius.circular(3),
        ),
      ),
    );
  }
}

/// A small muted list section header ("New Messages", "Older Messages").
class SectionHeader extends StatelessWidget {
  final String title;
  const SectionHeader(this.title, {super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
      child: Text(
        title,
        style: TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w400,
          color: AppColors.of(context).secondaryLabel,
        ),
      ),
    );
  }
}

/// A hairline separator inset from the left (iOS list style).
class InsetSeparator extends StatelessWidget {
  final double indent;
  const InsetSeparator({super.key, this.indent = 16});

  @override
  Widget build(BuildContext context) {
    return Divider(
      height: 0.5,
      thickness: 0.5,
      indent: indent,
      color: AppColors.of(context).separator,
    );
  }
}
