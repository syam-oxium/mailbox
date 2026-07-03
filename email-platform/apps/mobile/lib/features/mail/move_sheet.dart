import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/models/message.dart';
import '../../state/auth_controller.dart';
import '../../state/providers.dart';
import '../../widgets/avatar.dart';
import '../../widgets/ios.dart';
import 'folder_visuals.dart';

/// Presents the Apple Mail "Move this message to a new mailbox" picker.
void showMoveSheet(BuildContext context, WidgetRef ref, Message message) {
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Colors.transparent,
    builder: (_) => _MoveSheet(message: message),
  );
}

class _MoveSheet extends ConsumerWidget {
  final Message message;
  const _MoveSheet({required this.message});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = AppColors.of(context);
    final folders = ref.watch(foldersProvider);
    final account = ref.watch(authControllerProvider).account;

    return Container(
      decoration: BoxDecoration(
        color: colors.background,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(14)),
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SheetHandle(),
            Padding(
              padding: const EdgeInsets.only(top: 8, bottom: 2),
              child: Text(
                'Move this message to a new mailbox.',
                style: TextStyle(fontSize: 13, color: colors.secondaryLabel),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 12, 8),
              child: Row(
                children: [
                  Icon(CupertinoIcons.back, color: colors.blue),
                  Expanded(
                    child: Center(
                      child: Text(
                        account?.email ?? 'Mailbox',
                        style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                            color: colors.label),
                      ),
                    ),
                  ),
                  GestureDetector(
                    onTap: () => Navigator.pop(context),
                    child: Icon(CupertinoIcons.xmark_circle_fill,
                        color: colors.tertiaryLabel, size: 26),
                  ),
                ],
              ),
            ),
            // Message preview
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
              child: Row(
                children: [
                  Avatar(address: message.from, size: 34),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(message.from.displayName,
                            style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w600,
                                color: colors.label)),
                        Text(message.subject,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                                fontSize: 13, color: colors.secondaryLabel)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Divider(height: 0.5, color: colors.separator),
            Flexible(
              child: folders.when(
                data: (list) => ListView.separated(
                  shrinkWrap: true,
                  itemCount: list.length,
                  separatorBuilder: (_, _) => const InsetSeparator(indent: 54),
                  itemBuilder: (context, i) {
                    final f = list[i];
                    final current = f.id == message.folderId;
                    return GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: current
                          ? null
                          : () async {
                              await ref
                                  .read(mailRepositoryProvider)
                                  .move(message.id, f.id);
                              ref.invalidate(foldersProvider);
                              ref.invalidate(
                                  messagesProvider(message.folderId));
                              ref.invalidate(messagesProvider(f.id));
                              if (context.mounted) Navigator.pop(context);
                            },
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                        child: Row(
                          children: [
                            Icon(folderIcon(f.type),
                                color: current
                                    ? colors.tertiaryLabel
                                    : folderTint(f.type),
                                size: 22),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Text(f.name,
                                  style: TextStyle(
                                      fontSize: 17,
                                      color: current
                                          ? colors.tertiaryLabel
                                          : colors.label)),
                            ),
                            if (f.totalCount > 0)
                              Text('${f.totalCount}',
                                  style: TextStyle(
                                      fontSize: 15,
                                      color: colors.secondaryLabel)),
                          ],
                        ),
                      ),
                    );
                  },
                ),
                loading: () => const Padding(
                  padding: EdgeInsets.all(30),
                  child: CupertinoActivityIndicator(),
                ),
                error: (_, _) => const Padding(
                  padding: EdgeInsets.all(30),
                  child: Text('Could not load mailboxes'),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
