import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/formatting.dart';
import '../../core/theme.dart';
import '../../data/models/message.dart';
import '../../data/models/thread.dart';
import '../../state/providers.dart';
import '../../widgets/avatar.dart';
import '../compose/compose_screen.dart';
import 'compose_launcher.dart';
import 'move_sheet.dart';

/// Builds the quoted-original block prepended to replies/forwards.
String buildQuote(Message m) =>
    'On ${formatFullDate(m.date)}, ${m.from.displayName} <${m.from.email}> wrote:\n\n${m.body}';

/// Presents the Apple Mail message-actions sheet (Reply / Reply All / Forward /
/// Archive + Flag / Move / Trash / …).
void showMessageActions(
  BuildContext context,
  WidgetRef ref,
  Message message,
  Thread thread,
) {
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Colors.transparent,
    builder: (sheetContext) => _ActionsSheet(
      message: message,
      thread: thread,
      ref: ref,
    ),
  );
}

class _ActionsSheet extends StatelessWidget {
  final Message message;
  final Thread thread;
  final WidgetRef ref;

  const _ActionsSheet({
    required this.message,
    required this.thread,
    required this.ref,
  });

  void _refresh() {
    ref.invalidate(threadProvider(thread.id));
    ref.invalidate(foldersProvider);
  }

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    final subject = thread.subject;
    final reSubject = subject.startsWith('Re:') ? subject : 'Re: $subject';
    final fwdSubject = subject.startsWith('Fwd:') ? subject : 'Fwd: $subject';

    return Container(
      decoration: BoxDecoration(
        color: colors.groupedBackground,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(14)),
      ),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
            child: Column(
              children: [
                _Header(message: message),
                const SizedBox(height: 14),
                Row(
                  children: [
                    _BigAction(
                      icon: CupertinoIcons.arrowshape_turn_up_left,
                      label: 'Reply',
                      onTap: () {
                        Navigator.pop(context);
                        openCompose(
                          context,
                          mode: ComposeMode.reply,
                          to: [message.from.email],
                          subject: reSubject,
                          quoted: buildQuote(message),
                          inReplyToThreadId: thread.id,
                        );
                      },
                    ),
                    _BigAction(
                      icon: CupertinoIcons.arrowshape_turn_up_left_2,
                      label: 'Reply All',
                      onTap: () {
                        Navigator.pop(context);
                        openCompose(
                          context,
                          mode: ComposeMode.reply,
                          to: [message.from.email],
                          cc: message.cc.map((e) => e.email).toList(),
                          subject: reSubject,
                          quoted: buildQuote(message),
                          inReplyToThreadId: thread.id,
                        );
                      },
                    ),
                    _BigAction(
                      icon: CupertinoIcons.arrowshape_turn_up_right,
                      label: 'Forward',
                      onTap: () {
                        Navigator.pop(context);
                        openCompose(
                          context,
                          mode: ComposeMode.forward,
                          subject: fwdSubject,
                          quoted: buildQuote(message),
                        );
                      },
                    ),
                    _BigAction(
                      icon: CupertinoIcons.archivebox,
                      label: 'Archive',
                      onTap: () async {
                        Navigator.pop(context);
                        await ref
                            .read(mailRepositoryProvider)
                            .move(message.id, 'archive');
                        _refresh();
                      },
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                _Group(children: [
                  _ActionRow(
                    title: 'Remind Me',
                    icon: CupertinoIcons.clock,
                    onTap: () => Navigator.pop(context),
                  ),
                  _ActionRow(
                    title: message.isStarred ? 'Unflag' : 'Flag',
                    icon: CupertinoIcons.flag,
                    onTap: () async {
                      Navigator.pop(context);
                      await ref
                          .read(mailRepositoryProvider)
                          .toggleStar(message.id);
                      _refresh();
                    },
                  ),
                  _ActionRow(
                    title: 'Mark as Unread',
                    icon: CupertinoIcons.envelope_badge,
                    onTap: () async {
                      Navigator.pop(context);
                      await ref
                          .read(mailRepositoryProvider)
                          .setRead(message.id, read: false);
                      _refresh();
                    },
                  ),
                ]),
                const SizedBox(height: 16),
                _Group(children: [
                  _ActionRow(
                    title: 'Move Message',
                    icon: CupertinoIcons.folder,
                    onTap: () {
                      Navigator.pop(context);
                      showMoveSheet(context, ref, message);
                    },
                  ),
                  _ActionRow(
                    title: 'Move to Junk',
                    icon: CupertinoIcons.xmark_shield,
                    onTap: () async {
                      Navigator.pop(context);
                      await ref
                          .read(mailRepositoryProvider)
                          .move(message.id, 'spam');
                      _refresh();
                    },
                  ),
                  _ActionRow(
                    title: 'Trash Message',
                    icon: CupertinoIcons.trash,
                    destructive: true,
                    onTap: () async {
                      Navigator.pop(context);
                      await ref
                          .read(mailRepositoryProvider)
                          .move(message.id, 'trash');
                      _refresh();
                    },
                  ),
                ]),
                const SizedBox(height: 16),
                _Group(children: [
                  _ActionRow(
                    title: 'Mute',
                    icon: CupertinoIcons.bell_slash,
                    onTap: () => Navigator.pop(context),
                  ),
                  _ActionRow(
                    title: 'Print',
                    icon: CupertinoIcons.printer,
                    onTap: () => Navigator.pop(context),
                  ),
                ]),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  final Message message;
  const _Header({required this.message});

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    return Row(
      children: [
        Avatar(address: message.from, size: 44),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(message.from.displayName,
                  style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                      color: colors.label)),
              Text(message.snippet,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 14, color: colors.secondaryLabel)),
            ],
          ),
        ),
        const SizedBox(width: 8),
        GestureDetector(
          onTap: () => Navigator.pop(context),
          child: Container(
            width: 30,
            height: 30,
            decoration: BoxDecoration(
              color: colors.fill,
              shape: BoxShape.circle,
            ),
            child: Icon(CupertinoIcons.xmark,
                size: 16, color: colors.secondaryLabel),
          ),
        ),
      ],
    );
  }
}

class _BigAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _BigAction({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    return Expanded(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4),
        child: GestureDetector(
          onTap: onTap,
          child: Container(
            height: 64,
            decoration: BoxDecoration(
              color: colors.card,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(icon, size: 22, color: colors.label),
                const SizedBox(height: 5),
                Text(label,
                    style: TextStyle(fontSize: 12, color: colors.label)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Group extends StatelessWidget {
  final List<Widget> children;
  const _Group({required this.children});

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    final rows = <Widget>[];
    for (var i = 0; i < children.length; i++) {
      rows.add(children[i]);
      if (i != children.length - 1) {
        rows.add(Divider(
            height: 0.5, thickness: 0.5, indent: 16, color: colors.separator));
      }
    }
    return Container(
      decoration: BoxDecoration(
        color: colors.card,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(children: rows),
    );
  }
}

class _ActionRow extends StatelessWidget {
  final String title;
  final IconData icon;
  final VoidCallback onTap;
  final bool destructive;

  const _ActionRow({
    required this.title,
    required this.icon,
    required this.onTap,
    this.destructive = false,
  });

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    final color = destructive ? GroviaColors.danger : colors.label;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            Expanded(
              child: Text(title,
                  style: TextStyle(fontSize: 17, color: color)),
            ),
            Icon(icon, size: 21, color: color),
          ],
        ),
      ),
    );
  }
}
