import 'package:flutter/cupertino.dart';

import '../../data/models/folder.dart';

/// SF-style icon for a folder type (Apple Mail mailbox list).
IconData folderIcon(FolderType type) {
  switch (type) {
    case FolderType.inbox:
      return CupertinoIcons.tray;
    case FolderType.starred:
      return CupertinoIcons.star;
    case FolderType.sent:
      return CupertinoIcons.paperplane;
    case FolderType.drafts:
      return CupertinoIcons.doc;
    case FolderType.archive:
      return CupertinoIcons.archivebox;
    case FolderType.spam:
      return CupertinoIcons.xmark_shield;
    case FolderType.trash:
      return CupertinoIcons.trash;
    case FolderType.custom:
      return CupertinoIcons.folder;
  }
}

/// Tint used for the mailbox icon. Most are the system blue; trash/junk red.
Color folderTint(FolderType type) {
  switch (type) {
    case FolderType.trash:
    case FolderType.spam:
      return const Color(0xFFFF3B30);
    case FolderType.starred:
      return const Color(0xFFFF9500);
    default:
      return const Color(0xFF007AFF);
  }
}
