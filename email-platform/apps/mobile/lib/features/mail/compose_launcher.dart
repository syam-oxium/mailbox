import 'package:flutter/material.dart';

import '../compose/compose_screen.dart';

/// Presents the compose screen as an Apple Mail-style modal sheet that slides
/// up over the current screen (nearly full height, rounded top, grabber).
Future<void> openCompose(
  BuildContext context, {
  ComposeMode mode = ComposeMode.newMessage,
  List<String> to = const [],
  List<String> cc = const [],
  String subject = '',
  String? quoted,
  String? inReplyToThreadId,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Colors.transparent,
    barrierColor: Colors.black.withValues(alpha: 0.25),
    builder: (_) => FractionallySizedBox(
      heightFactor: 0.94,
      child: ComposeScreen(
        mode: mode,
        initialTo: to,
        initialCc: cc,
        initialSubject: subject,
        quoted: quoted,
        inReplyToThreadId: inReplyToThreadId,
      ),
    ),
  );
}
