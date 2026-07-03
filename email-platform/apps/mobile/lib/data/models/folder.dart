import 'package:flutter/foundation.dart';

/// Well-known mailbox folders. `custom` covers user-created labels.
enum FolderType { inbox, starred, sent, drafts, archive, spam, trash, custom }

FolderType folderTypeFromString(String? raw) {
  switch (raw?.toLowerCase()) {
    case 'inbox':
      return FolderType.inbox;
    case 'starred':
      return FolderType.starred;
    case 'sent':
      return FolderType.sent;
    case 'drafts':
      return FolderType.drafts;
    case 'archive':
      return FolderType.archive;
    case 'spam':
    case 'junk':
      return FolderType.spam;
    case 'trash':
    case 'deleted':
      return FolderType.trash;
    default:
      return FolderType.custom;
  }
}

/// An immutable mailbox folder with unread/total counts.
@immutable
class Folder {
  final String id;
  final String name;
  final FolderType type;
  final int unreadCount;
  final int totalCount;

  const Folder({
    required this.id,
    required this.name,
    required this.type,
    this.unreadCount = 0,
    this.totalCount = 0,
  });

  Folder copyWith({int? unreadCount, int? totalCount}) => Folder(
        id: id,
        name: name,
        type: type,
        unreadCount: unreadCount ?? this.unreadCount,
        totalCount: totalCount ?? this.totalCount,
      );

  factory Folder.fromJson(Map<String, dynamic> json) => Folder(
        id: (json['id'] ?? '').toString(),
        name: (json['name'] as String?)?.trim() ?? 'Folder',
        type: folderTypeFromString(json['type'] as String?),
        unreadCount: (json['unreadCount'] as num?)?.toInt() ?? 0,
        totalCount: (json['totalCount'] as num?)?.toInt() ?? 0,
      );

  @override
  bool operator ==(Object other) => other is Folder && other.id == id;

  @override
  int get hashCode => id.hashCode;
}
