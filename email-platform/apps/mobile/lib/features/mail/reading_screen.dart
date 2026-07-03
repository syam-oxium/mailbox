import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/formatting.dart';
import '../../core/theme.dart';
import '../../data/models/message.dart';
import '../../data/models/thread.dart';
import '../../state/providers.dart';
import '../../widgets/avatar.dart';
import 'attachment_tile.dart';
import 'message_actions_sheet.dart';
import 'move_sheet.dart';

/// Apple Mail reading view: subject, stacked messages, up/down nav, and the
/// floating action bar (flag · move · reply).
class ReadingScreen extends ConsumerWidget {
  final String threadId;

  const ReadingScreen({super.key, required this.threadId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = AppColors.of(context);
    final thread = ref.watch(threadProvider(threadId));

    return Scaffold(
      backgroundColor: colors.background,
      body: Stack(
        children: [
          thread.when(
            data: (t) => _ThreadBody(thread: t),
            loading: () => const Center(child: CupertinoActivityIndicator()),
            error: (_, _) =>
                const Center(child: Text('Could not load this conversation')),
          ),
          thread.maybeWhen(
            data: (t) => t.messages.isEmpty
                ? const SizedBox.shrink()
                : _ReadingActionBar(message: t.latest, thread: t),
            orElse: () => const SizedBox.shrink(),
          ),
        ],
      ),
    );
  }
}

class _ThreadBody extends StatelessWidget {
  final Thread thread;
  const _ThreadBody({required this.thread});

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    return CustomScrollView(
      slivers: [
        SliverAppBar(
          pinned: true,
          backgroundColor: colors.background,
          surfaceTintColor: Colors.transparent,
          leadingWidth: 44,
          leading: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () => context.pop(),
            child: Icon(CupertinoIcons.back, color: colors.blue),
          ),
          actions: [
            Icon(CupertinoIcons.chevron_up, color: colors.tertiaryLabel),
            const SizedBox(width: 20),
            Icon(CupertinoIcons.chevron_down, color: colors.blue),
            const SizedBox(width: 14),
          ],
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
            child: Text(
              thread.subject,
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w700,
                color: colors.label,
                height: 1.2,
              ),
            ),
          ),
        ),
        SliverList.builder(
          itemCount: thread.messages.length,
          itemBuilder: (context, i) =>
              _MessageBlock(message: thread.messages[i]),
        ),
        const SliverToBoxAdapter(child: SizedBox(height: 120)),
      ],
    );
  }
}

class _MessageBlock extends StatelessWidget {
  final Message message;
  const _MessageBlock({required this.message});

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 6, 16, 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Avatar(address: message.from, size: 40),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      message.from.displayName,
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                        color: colors.label,
                      ),
                    ),
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            'To: ${message.to.map((e) => e.displayName).join(', ')}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                                fontSize: 13, color: colors.secondaryLabel),
                          ),
                        ),
                        Icon(CupertinoIcons.chevron_down,
                            size: 12, color: colors.tertiaryLabel),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Text(
                formatListDate(message.date),
                style: TextStyle(fontSize: 13, color: colors.secondaryLabel),
              ),
            ],
          ),
          const SizedBox(height: 14),
          SelectableText(
            message.body,
            style: TextStyle(fontSize: 16, height: 1.4, color: colors.label),
          ),
          if (message.hasAttachments) ...[
            const SizedBox(height: 10),
            for (final a in message.attachments)
              AttachmentTile(
                attachment: a,
                onOpen: () => ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text('Opening ${a.filename}…')),
                ),
              ),
          ],
          const SizedBox(height: 8),
          Divider(height: 1, color: colors.separator),
        ],
      ),
    );
  }
}

/// The floating reading action bar: flag · move · reply, plus compose.
class _ReadingActionBar extends ConsumerWidget {
  final Message message;
  final Thread thread;

  const _ReadingActionBar({required this.message, required this.thread});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = AppColors.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    Widget action(IconData icon, VoidCallback onTap, {Color? color}) =>
        GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
            child: Icon(icon, size: 24, color: color ?? colors.blue),
          ),
        );

    return Positioned(
      left: 16,
      right: 16,
      bottom: MediaQuery.of(context).padding.bottom + 6,
      child: Row(
        children: [
          Container(
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF1C1C1E) : Colors.white,
              borderRadius: BorderRadius.circular(24),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.1),
                  blurRadius: 12,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                action(
                  message.isStarred
                      ? CupertinoIcons.flag_fill
                      : CupertinoIcons.flag,
                  () async {
                    await ref.read(mailRepositoryProvider).toggleStar(message.id);
                    ref.invalidate(threadProvider(thread.id));
                    ref.invalidate(foldersProvider);
                  },
                  color: message.isStarred ? GroviaColors.warning : colors.blue,
                ),
                action(CupertinoIcons.folder, () => showMoveSheet(context, ref, message)),
                action(CupertinoIcons.arrowshape_turn_up_left,
                    () => showMessageActions(context, ref, message, thread)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
