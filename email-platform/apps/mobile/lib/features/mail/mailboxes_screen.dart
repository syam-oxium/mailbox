import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../data/models/folder.dart';
import '../../state/providers.dart';
import '../../widgets/ios.dart';
import 'compose_launcher.dart';
import 'folder_visuals.dart';

/// Apple Mail "Mailboxes" root: the list of folders with unread counts.
class MailboxesScreen extends ConsumerWidget {
  const MailboxesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = AppColors.of(context);
    final folders = ref.watch(foldersProvider);

    return Scaffold(
      backgroundColor: colors.background,
      body: Stack(
        children: [
          RefreshIndicator(
            onRefresh: () async {
              ref.invalidate(foldersProvider);
              await ref.read(foldersProvider.future);
            },
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              slivers: [
                SliverAppBar.large(
                  pinned: true,
                  backgroundColor: colors.background,
                  surfaceTintColor: Colors.transparent,
                  title: const Text('Mailboxes'),
                  actions: [
                    CupertinoButton(
                      onPressed: () {},
                      child: const Text('Edit'),
                    ),
                  ],
                ),
                folders.when(
                  data: (list) => SliverList.builder(
                    itemCount: list.length,
                    itemBuilder: (context, i) => _MailboxRow(
                      folder: list[i],
                      isLast: i == list.length - 1,
                    ),
                  ),
                  loading: () => const SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(child: CupertinoActivityIndicator()),
                  ),
                  error: (_, _) => const SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(child: Text('Could not load mailboxes')),
                  ),
                ),
                const SliverToBoxAdapter(child: SizedBox(height: 96)),
              ],
            ),
          ),
          _BottomComposeBar(),
        ],
      ),
    );
  }
}

class _MailboxRow extends StatelessWidget {
  final Folder folder;
  final bool isLast;

  const _MailboxRow({required this.folder, required this.isLast});

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    return Column(
      children: [
        GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => context.push('/folder/${folder.id}'),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 11, 12, 11),
            child: Row(
              children: [
                Icon(folderIcon(folder.type),
                    color: folderTint(folder.type), size: 24),
                const SizedBox(width: 14),
                Expanded(
                  child: Text(
                    folder.name,
                    style: TextStyle(fontSize: 17, color: colors.label),
                  ),
                ),
                if (folder.type == FolderType.inbox && folder.unreadCount > 0)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: Text(
                      '${folder.unreadCount}',
                      style: TextStyle(
                        fontSize: 17,
                        color: colors.secondaryLabel,
                      ),
                    ),
                  )
                else if (folder.totalCount > 0)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: Text(
                      '${folder.totalCount}',
                      style: TextStyle(
                        fontSize: 17,
                        color: colors.secondaryLabel,
                      ),
                    ),
                  ),
                Icon(CupertinoIcons.chevron_right,
                    size: 15, color: colors.tertiaryLabel),
              ],
            ),
          ),
        ),
        if (!isLast) const InsetSeparator(indent: 54),
      ],
    );
  }
}

/// Floating bottom bar on the Mailboxes screen: status text + compose button.
class _BottomComposeBar extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    return Positioned(
      left: 0,
      right: 0,
      bottom: 0,
      child: Container(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(context).padding.bottom + 8,
          top: 8,
          left: 20,
          right: 20,
        ),
        child: Row(
          children: [
            const Spacer(),
            Text(
              'Updated Just Now',
              style: TextStyle(fontSize: 12, color: colors.secondaryLabel),
            ),
            const Spacer(),
            GestureDetector(
              onTap: () => openCompose(context),
              child: Icon(CupertinoIcons.square_pencil,
                  size: 26, color: colors.blue),
            ),
          ],
        ),
      ),
    );
  }
}
