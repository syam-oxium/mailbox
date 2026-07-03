import 'package:flutter/material.dart';

import '../data/models/email_address.dart';

/// A circular initials avatar whose colour is derived deterministically from
/// the address, so the same sender always gets the same colour.
class Avatar extends StatelessWidget {
  final EmailAddress address;
  final double size;

  const Avatar({super.key, required this.address, this.size = 44});

  static const _palette = <Color>[
    Color(0xFF1B75D0),
    Color(0xFF7C3AED),
    Color(0xFF0891B2),
    Color(0xFFDB2777),
    Color(0xFFEA580C),
    Color(0xFF059669),
    Color(0xFFCA8A04),
    Color(0xFF4F46E5),
  ];

  Color get _color {
    var hash = 0;
    for (final unit in address.email.codeUnits) {
      hash = (hash * 31 + unit) & 0x7fffffff;
    }
    return _palette[hash % _palette.length];
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: _color,
        shape: BoxShape.circle,
      ),
      child: Text(
        address.initials,
        style: TextStyle(
          color: Colors.white,
          fontSize: size * 0.4,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}
