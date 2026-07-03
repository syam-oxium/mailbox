import 'package:flutter/cupertino.dart';

import '../../core/formatting.dart';
import '../../core/theme.dart';
import '../../data/models/folder.dart';
import '../../data/models/message.dart';
import '../../widgets/avatar.dart';

/// A single Apple Mail message row: unread dot · avatar · sender / subject /
/// preview · time + chevron.
class MessageTile extends StatelessWidget {
  final Message message;
  final FolderType folderType;
  final VoidCallback onTap;

  const MessageTile({
    super.key,
    required this.message,
    required this.folderType,
    required this.onTap,
  });

  String get _primaryName {
    if (folderType == FolderType.sent || folderType == FolderType.drafts) {
      final to = message.to;
      return to.isEmpty ? '(no recipient)' : to.first.displayName;
    }
    return message.from.displayName;
  }

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    final unread = !message.isRead;

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Container(
        color: colors.background,
        padding: const EdgeInsets.fromLTRB(6, 10, 14, 10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Unread dot gutter
            SizedBox(
              width: 22,
              child: unread
                  ? Padding(
                      padding: const EdgeInsets.only(top: 6, left: 4),
                      child: Container(
                        width: 10,
                        height: 10,
                        decoration: BoxDecoration(
                          color: colors.blue,
                          shape: BoxShape.circle,
                        ),
                      ),
                    )
                  : null,
            ),
            Avatar(address: message.from, size: 40),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          _primaryName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                            color: colors.label,
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      Text(
                        formatListDate(message.date),
                        style: TextStyle(
                          fontSize: 15,
                          color: colors.secondaryLabel,
                        ),
                      ),
                      const SizedBox(width: 2),
                      Icon(CupertinoIcons.chevron_right,
                          size: 14, color: colors.tertiaryLabel),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    message.subject,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 15, color: colors.label),
                  ),
                  const SizedBox(height: 1),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Text(
                          message.snippet,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 15,
                            height: 1.25,
                            color: colors.secondaryLabel,
                          ),
                        ),
                      ),
                      if (message.hasAttachments)
                        Padding(
                          padding: const EdgeInsets.only(left: 6, top: 2),
                          child: Icon(CupertinoIcons.paperclip,
                              size: 15, color: colors.secondaryLabel),
                        ),
                      if (message.isStarred)
                        Padding(
                          padding: const EdgeInsets.only(left: 6, top: 2),
                          child: Icon(CupertinoIcons.flag_fill,
                              size: 14, color: GroviaColors.warning),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
