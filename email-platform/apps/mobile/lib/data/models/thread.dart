import 'package:flutter/foundation.dart';

import 'email_address.dart';
import 'message.dart';

/// An immutable conversation: an ordered list of messages sharing a thread id.
@immutable
class Thread {
  final String id;
  final String subject;
  final List<Message> messages;

  const Thread({
    required this.id,
    required this.subject,
    required this.messages,
  });

  /// Most recent message in the conversation.
  Message get latest => messages.last;

  int get unreadCount => messages.where((m) => !m.isRead).length;

  /// Distinct participants across the whole conversation, in first-seen order.
  List<EmailAddress> get participants {
    final seen = <String>{};
    final result = <EmailAddress>[];
    for (final m in messages) {
      if (seen.add(m.from.email)) result.add(m.from);
    }
    return result;
  }

  factory Thread.fromJson(Map<String, dynamic> json) {
    final messages = ((json['messages'] as List?) ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(Message.fromJson)
        .toList()
      ..sort((a, b) => a.date.compareTo(b.date));
    return Thread(
      id: (json['id'] ?? '').toString(),
      subject: (json['subject'] as String?)?.trim() ??
          (messages.isNotEmpty ? messages.first.subject : '(no subject)'),
      messages: messages,
    );
  }
}
