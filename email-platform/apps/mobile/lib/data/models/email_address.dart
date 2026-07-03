import 'package:flutter/foundation.dart';

/// An immutable email participant (name + address).
@immutable
class EmailAddress {
  final String name;
  final String email;

  const EmailAddress({required this.name, required this.email});

  /// Prefer the human name, falling back to the raw address.
  String get displayName => name.trim().isNotEmpty ? name : email;

  /// One or two letters for avatar fallbacks.
  String get initials {
    final source = displayName.trim();
    if (source.isEmpty) return '?';
    final parts = source.split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.length == 1) {
      return parts.first.substring(0, 1).toUpperCase();
    }
    return (parts.first.substring(0, 1) + parts.last.substring(0, 1)).toUpperCase();
  }

  factory EmailAddress.fromJson(Map<String, dynamic> json) => EmailAddress(
        name: (json['name'] as String?)?.trim() ?? '',
        email: (json['email'] as String?)?.trim() ?? '',
      );

  Map<String, dynamic> toJson() => {'name': name, 'email': email};

  @override
  bool operator ==(Object other) =>
      other is EmailAddress && other.email == email && other.name == name;

  @override
  int get hashCode => Object.hash(name, email);

  @override
  String toString() => name.isEmpty ? email : '$name <$email>';
}
