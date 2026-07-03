import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_slidable/flutter_slidable.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../data/models/folder.dart';
import '../../data/models/message.dart';
import '../../state/auth_controller.dart';
import '../../state/providers.dart';
import '../../widgets/ios.dart';
import 'compose_launcher.dart';
import 'message_tile.dart';

/// Apple Mail message list for a folder: large title, account subtitle,
/// swipeable rows, and the floating filter/search/compose bar.
class MessageListScreen extends ConsumerWidget {
  final String folderId;

  const MessageListScreen({super.key, required this.folderId});

  Folder? _folder(WidgetRef ref) {
    final folders = ref.read(foldersProvider).value;
    final match = folders?.where((f) => f.id == folderId);
    return (match == null || match.isEmpty) ? null : match.first;
  }

  Future<void> _refresh(WidgetRef ref) async {
    ref.invalidate(foldersProvider);
    ref.invalidate(messagesProvider(folderId));
    await ref.read(messagesProvider(folderId).future);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = AppColors.of(context);
    final messages = ref.watch(messagesProvider(folderId));
    final folder = _folder(ref);
    final folderName = folder?.name ??
        (folderId.isEmpty
            ? 'Mailbox'
            : folderId[0].toUpperCase() + folderId.substring(1));
    final account = ref.watch(authControllerProvider).account;
    final folderType = folder?.type ?? FolderType.custom;

    return Scaffold(
      backgroundColor: colors.background,
      body: Stack(
        children: [
          RefreshIndicator(
            onRefresh: () => _refresh(ref),
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              slivers: [
                SliverAppBar.large(
                  pinned: true,
                  backgroundColor: colors.background,
                  surfaceTintColor: Colors.transparent,
                  leadingWidth: 44,
                  leading: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () => context.pop(),
                    child: Icon(CupertinoIcons.back, color: colors.blue),
                  ),
                  title: Text(folderName),
                  actions: [
                    CupertinoButton(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      onPressed: () {},
                      child: const Text('Select'),
                    ),
                    Padding(
                      padding: const EdgeInsets.only(right: 12),
                      child: CircleGlyphButton(
                        icon: CupertinoIcons.ellipsis,
                        background: colors.fill,
                        onTap: () {},
                      ),
                    ),
                  ],
                ),
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                    child: Text(
                      '${account?.email ?? ''} · Updated Just Now',
                      style: TextStyle(
                        fontSize: 13,
                        color: colors.secondaryLabel,
                      ),
                    ),
                  ),
                ),
                messages.when(
                  data: (list) => list.isEmpty
                      ? const SliverFillRemaining(
                          hasScrollBody: false,
                          child: _NoMail(),
                        )
                      : SliverList.builder(
                          itemCount: list.length,
                          itemBuilder: (context, i) => _SwipeableRow(
                            message: list[i],
                            folderId: folderId,
                            folderType: folderType,
                            isLast: i == list.length - 1,
                          ),
                        ),
                  loading: () => const SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(child: CupertinoActivityIndicator()),
                  ),
                  error: (e, _) => SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(
                      child: Text(_describe(e),
                          style: TextStyle(color: colors.secondaryLabel)),
                    ),
                  ),
                ),
                const SliverToBoxAdapter(child: SizedBox(height: 108)),
              ],
            ),
          ),
          const _InboxBottomBar(),
        ],
      ),
    );
  }

  String _describe(Object e) {
    final m = (e as dynamic).message;
    return m is String && m.isNotEmpty ? m : 'Something went wrong.';
  }
}

class _NoMail extends StatelessWidget {
  const _NoMail();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.only(bottom: 80),
        child: Text(
          'No Mail',
          style: TextStyle(
            fontSize: 22,
            fontWeight: FontWeight.w700,
            color: AppColors.of(context).label,
          ),
        ),
      ),
    );
  }
}

/// Wraps a [MessageTile] in swipe actions matching Apple Mail.
class _SwipeableRow extends ConsumerWidget {
  final Message message;
  final String folderId;
  final FolderType folderType;
  final bool isLast;

  const _SwipeableRow({
    required this.message,
    required this.folderId,
    required this.folderType,
    required this.isLast,
  });

  void _invalidate(WidgetRef ref) {
    ref.invalidate(messagesProvider(folderId));
    ref.invalidate(foldersProvider);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final repo = ref.read(mailRepositoryProvider);
    return Column(
      children: [
        Slidable(
          key: ValueKey(message.id),
          startActionPane: ActionPane(
            motion: const DrawerMotion(),
            extentRatio: 0.5,
            children: [
              SlidableAction(
                onPressed: (_) async {
                  await repo.setRead(message.id, read: !message.isRead);
                  _invalidate(ref);
                },
                backgroundColor: GroviaColors.primary,
                foregroundColor: Colors.white,
                icon: message.isRead
                    ? CupertinoIcons.envelope_badge
                    : CupertinoIcons.envelope_open,
                label: message.isRead ? 'Unread' : 'Read',
              ),
              SlidableAction(
                onPressed: (_) async {
                  await repo.toggleStar(message.id);
                  _invalidate(ref);
                },
                backgroundColor: GroviaColors.warning,
                foregroundColor: Colors.white,
                icon: CupertinoIcons.flag_fill,
                label: 'Flag',
              ),
            ],
          ),
          endActionPane: ActionPane(
            motion: const DrawerMotion(),
            extentRatio: 0.5,
            children: [
              SlidableAction(
                onPressed: (_) async {
                  await repo.move(message.id, 'archive');
                  _invalidate(ref);
                },
                backgroundColor: GroviaColors.success,
                foregroundColor: Colors.white,
                icon: CupertinoIcons.archivebox_fill,
                label: 'Archive',
              ),
              SlidableAction(
                onPressed: (_) async {
                  await repo.move(message.id, 'trash');
                  _invalidate(ref);
                },
                backgroundColor: GroviaColors.danger,
                foregroundColor: Colors.white,
                icon: CupertinoIcons.trash_fill,
                label: 'Trash',
              ),
            ],
          ),
          child: MessageTile(
            message: message,
            folderType: folderType,
            onTap: () async {
              if (!message.isRead) {
                await repo.setRead(message.id, read: true);
                _invalidate(ref);
              }
              if (context.mounted) {
                context.push('/thread/${message.threadId}');
              }
            },
          ),
        ),
        if (!isLast) const InsetSeparator(indent: 78),
      ],
    );
  }
}

/// The floating bottom bar: filter · search · compose.
class _InboxBottomBar extends StatelessWidget {
  const _InboxBottomBar();

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    return Positioned(
      left: 0,
      right: 0,
      bottom: 0,
      child: Container(
        padding: EdgeInsets.only(
          left: 16,
          right: 16,
          top: 6,
          bottom: MediaQuery.of(context).padding.bottom + 6,
        ),
        child: Row(
          children: [
            CircleGlyphButton(
              icon: CupertinoIcons.line_horizontal_3_decrease,
              background: colors.fill,
              foreground: colors.blue,
              onTap: () {},
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Container(
                height: 38,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                decoration: BoxDecoration(
                  color: colors.fill,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  children: [
                    Icon(CupertinoIcons.search,
                        size: 18, color: colors.secondaryLabel),
                    const SizedBox(width: 6),
                    Text('Search',
                        style: TextStyle(
                            fontSize: 16, color: colors.secondaryLabel)),
                    const Spacer(),
                    Icon(CupertinoIcons.mic_fill,
                        size: 17, color: colors.secondaryLabel),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 10),
            CircleGlyphButton(
              icon: CupertinoIcons.square_pencil,
              background: colors.fill,
              foreground: colors.blue,
              onTap: () => openCompose(context),
            ),
          ],
        ),
      ),
    );
  }
}
