import 'package:flutter/foundation.dart';

import 'attachment.dart';
import 'email_address.dart';

/// An immutable email message.
@immutable
class Message {
  final String id;
  final String threadId;
  final String folderId;
  final EmailAddress from;
  final List<EmailAddress> to;
  final List<EmailAddress> cc;
  final String subject;
  final String snippet;
  final String body;
  final DateTime date;
  final bool isRead;
  final bool isStarred;
  final List<Attachment> attachments;

  const Message({
    required this.id,
    required this.threadId,
    required this.folderId,
    required this.from,
    required this.to,
    required this.subject,
    required this.snippet,
    required this.body,
    required this.date,
    this.cc = const [],
    this.isRead = false,
    this.isStarred = false,
    this.attachments = const [],
  });

  bool get hasAttachments => attachments.isNotEmpty;

  Message copyWith({
    bool? isRead,
    bool? isStarred,
    String? folderId,
  }) =>
      Message(
        id: id,
        threadId: threadId,
        folderId: folderId ?? this.folderId,
        from: from,
        to: to,
        cc: cc,
        subject: subject,
        snippet: snippet,
        body: body,
        date: date,
        isRead: isRead ?? this.isRead,
        isStarred: isStarred ?? this.isStarred,
        attachments: attachments,
      );

  factory Message.fromJson(Map<String, dynamic> json) {
    List<EmailAddress> addrs(String key) =>
        ((json[key] as List?) ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(EmailAddress.fromJson)
            .toList(growable: false);

    return Message(
      id: (json['id'] ?? '').toString(),
      threadId: (json['threadId'] ?? json['id'] ?? '').toString(),
      folderId: (json['folderId'] ?? 'inbox').toString(),
      from: EmailAddress.fromJson(
          (json['from'] as Map<String, dynamic>?) ?? const {}),
      to: addrs('to'),
      cc: addrs('cc'),
      subject: (json['subject'] as String?)?.trim() ?? '(no subject)',
      snippet: (json['snippet'] as String?)?.trim() ?? '',
      body: (json['body'] as String?) ?? '',
      date: DateTime.tryParse((json['date'] ?? '').toString())?.toLocal() ??
          DateTime.fromMillisecondsSinceEpoch(0),
      isRead: json['isRead'] as bool? ?? false,
      isStarred: json['isStarred'] as bool? ?? false,
      attachments: ((json['attachments'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(Attachment.fromJson)
          .toList(growable: false),
    );
  }

  @override
  bool operator ==(Object other) => other is Message && other.id == id;

  @override
  int get hashCode => id.hashCode;
}
