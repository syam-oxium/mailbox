import 'package:flutter/foundation.dart';

import 'email_address.dart';

/// The signed-in user's mailbox account.
@immutable
class Account {
  final String id;
  final String email;
  final String displayName;

  const Account({
    required this.id,
    required this.email,
    required this.displayName,
  });

  EmailAddress get address => EmailAddress(name: displayName, email: email);

  factory Account.fromJson(Map<String, dynamic> json) => Account(
        id: (json['id'] ?? json['userId'] ?? '').toString(),
        email: (json['email'] as String?)?.trim() ?? '',
        displayName: (json['displayName'] as String?)?.trim() ??
            (json['name'] as String?)?.trim() ??
            (json['email'] as String?)?.split('@').first ??
            'User',
      );

  Map<String, dynamic> toJson() =>
      {'id': id, 'email': email, 'displayName': displayName};

  @override
  bool operator ==(Object other) => other is Account && other.id == id;

  @override
  int get hashCode => id.hashCode;
}
