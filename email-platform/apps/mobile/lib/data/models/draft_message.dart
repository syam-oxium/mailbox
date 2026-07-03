import 'package:flutter/foundation.dart';

/// An outgoing message being composed. Immutable — the compose UI builds a
/// fresh copy on each edit and hands the final value to the repository.
@immutable
class DraftMessage {
  final List<String> to;
  final List<String> cc;
  final String subject;
  final String body;

  /// Set when replying, so the backend can thread the reply correctly.
  final String? inReplyToThreadId;

  const DraftMessage({
    this.to = const [],
    this.cc = const [],
    this.subject = '',
    this.body = '',
    this.inReplyToThreadId,
  });

  DraftMessage copyWith({
    List<String>? to,
    List<String>? cc,
    String? subject,
    String? body,
    String? inReplyToThreadId,
  }) =>
      DraftMessage(
        to: to ?? this.to,
        cc: cc ?? this.cc,
        subject: subject ?? this.subject,
        body: body ?? this.body,
        inReplyToThreadId: inReplyToThreadId ?? this.inReplyToThreadId,
      );

  bool get hasRecipients => to.any((e) => e.trim().isNotEmpty);

  Map<String, dynamic> toJson() => {
        'to': to,
        'cc': cc,
        'subject': subject,
        'body': body,
        if (inReplyToThreadId != null) 'inReplyToThreadId': inReplyToThreadId,
      };

  /// Parses a comma/semicolon separated recipient string into trimmed emails.
  static List<String> parseRecipients(String raw) => raw
      .split(RegExp(r'[,;]'))
      .map((e) => e.trim())
      .where((e) => e.isNotEmpty)
      .toList(growable: false);
}
