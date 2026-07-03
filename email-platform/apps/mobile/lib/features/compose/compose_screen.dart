import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_quill/flutter_quill.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/models/draft_message.dart';
import '../../state/auth_controller.dart';
import '../../state/providers.dart';
import '../../widgets/ios.dart';
import 'format_panel.dart';
import 'recipient_field.dart';

enum ComposeMode { newMessage, reply, forward }

/// Apple Mail compose sheet: X / send-arrow, big title, To / Cc-Bcc-From /
/// Subject fields, a rich-text body, and the Format panel.
class ComposeScreen extends ConsumerStatefulWidget {
  final ComposeMode mode;
  final List<String> initialTo;
  final List<String> initialCc;
  final String initialSubject;
  final String? quoted;
  final String? inReplyToThreadId;

  const ComposeScreen({
    super.key,
    this.mode = ComposeMode.newMessage,
    this.initialTo = const [],
    this.initialCc = const [],
    this.initialSubject = '',
    this.quoted,
    this.inReplyToThreadId,
  });

  @override
  ConsumerState<ComposeScreen> createState() => _ComposeScreenState();
}

class _ComposeScreenState extends ConsumerState<ComposeScreen> {
  late List<String> _to = [...widget.initialTo];
  late List<String> _cc = [...widget.initialCc];
  late final TextEditingController _subject =
      TextEditingController(text: widget.initialSubject);
  late final QuillController _body = _buildBody();
  final FocusNode _bodyFocus = FocusNode();

  bool _showCc = false;
  bool _showFormat = false;
  bool _sending = false;

  QuillController _buildBody() {
    final doc = Document();
    final buffer = StringBuffer('\nSent from my iPhone');
    if (widget.quoted != null && widget.quoted!.isNotEmpty) {
      buffer.write('\n\n${widget.quoted}');
    }
    doc.insert(0, buffer.toString());
    return QuillController(
      document: doc,
      selection: const TextSelection.collapsed(offset: 0),
    );
  }

  @override
  void initState() {
    super.initState();
    _subject.addListener(() => setState(() {}));
    _showCc = _cc.isNotEmpty;
  }

  @override
  void dispose() {
    _subject.dispose();
    _body.dispose();
    _bodyFocus.dispose();
    super.dispose();
  }

  String get _title =>
      _subject.text.trim().isNotEmpty ? _subject.text.trim() : 'New Message';

  Future<void> _send() async {
    if (_to.isEmpty) return;
    setState(() => _sending = true);
    final draft = DraftMessage(
      to: _to,
      cc: _cc,
      subject: _subject.text.trim(),
      body: _body.document.toPlainText().trimRight(),
      inReplyToThreadId: widget.inReplyToThreadId,
    );
    try {
      await ref.read(mailRepositoryProvider).send(draft);
      ref.invalidate(foldersProvider);
      ref.invalidate(messagesProvider('sent'));
      if (!mounted) return;
      Navigator.of(context).pop();
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('Message sent')));
    } catch (e) {
      if (!mounted) return;
      setState(() => _sending = false);
      final m = (e as dynamic).message;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(m is String ? m : 'Could not send the message.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    final canSend = _to.isNotEmpty && !_sending;
    final account = ref.watch(authControllerProvider).account;

    return Container(
      decoration: BoxDecoration(
        color: colors.card,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(12)),
      ),
      child: Column(
        children: [
          const SheetHandle(),
          // Header
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 6),
            child: Row(
              children: [
                CircleGlyphButton(
                  icon: CupertinoIcons.xmark,
                  background: colors.fill,
                  onTap: () => Navigator.of(context).maybePop(),
                ),
                const Spacer(),
                _sending
                    ? const SizedBox(
                        width: 36,
                        height: 36,
                        child: Center(child: CupertinoActivityIndicator()))
                    : GestureDetector(
                        onTap: canSend ? _send : null,
                        child: Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: canSend ? colors.blue : colors.fill,
                            shape: BoxShape.circle,
                          ),
                          child: Icon(CupertinoIcons.arrow_up,
                              size: 22,
                              color: canSend
                                  ? Colors.white
                                  : colors.tertiaryLabel),
                        ),
                      ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 2, 16, 8),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text(
                _title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.w700,
                    color: colors.label),
              ),
            ),
          ),
          // Fields
          RecipientField(
            label: 'To:',
            initial: _to,
            autofocus: widget.mode == ComposeMode.newMessage,
            showAddButton: true,
            onChanged: (v) => setState(() => _to = v),
          ),
          Divider(height: 0.5, indent: 16, color: colors.separator),
          if (_showCc) ...[
            RecipientField(
              label: 'Cc:',
              initial: _cc,
              onChanged: (v) => setState(() => _cc = v),
            ),
            Divider(height: 0.5, indent: 16, color: colors.separator),
          ] else
            GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => setState(() => _showCc = true),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 11),
                child: Row(
                  children: [
                    Text('Cc/Bcc, From: ',
                        style: TextStyle(
                            fontSize: 16, color: colors.secondaryLabel)),
                    Expanded(
                      child: Text(
                        account?.email ?? '',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style:
                            TextStyle(fontSize: 16, color: colors.secondaryLabel),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          if (!_showCc)
            Divider(height: 0.5, indent: 16, color: colors.separator),
          // Subject
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Row(
              children: [
                Text('Subject: ',
                    style:
                        TextStyle(fontSize: 16, color: colors.secondaryLabel)),
                Expanded(
                  child: TextField(
                    controller: _subject,
                    textCapitalization: TextCapitalization.sentences,
                    style: TextStyle(fontSize: 16, color: colors.label),
                    cursorColor: colors.blue,
                    decoration: const InputDecoration(
                      isDense: true,
                      border: InputBorder.none,
                      contentPadding: EdgeInsets.symmetric(vertical: 8),
                    ),
                  ),
                ),
              ],
            ),
          ),
          Divider(height: 0.5, color: colors.separator),
          // Body
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: DefaultTextStyle.merge(
                style: TextStyle(fontSize: 16, height: 1.4, color: colors.label),
                child: QuillEditor.basic(
                  controller: _body,
                  focusNode: _bodyFocus,
                  config: const QuillEditorConfig(
                    placeholder: 'Message',
                    padding: EdgeInsets.zero,
                  ),
                ),
              ),
            ),
          ),
          // Bottom: format panel or accessory bar (above keyboard)
          AnimatedPadding(
            duration: const Duration(milliseconds: 100),
            padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
            child: _showFormat
                ? FormatPanel(
                    controller: _body,
                    onClose: () => setState(() => _showFormat = false),
                  )
                : _AccessoryBar(
                    onFormat: () {
                      _bodyFocus.requestFocus();
                      setState(() => _showFormat = true);
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

/// The keyboard accessory bar with the "Aa" format toggle and attach icons.
class _AccessoryBar extends StatelessWidget {
  final VoidCallback onFormat;
  const _AccessoryBar({required this.onFormat});

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    return Container(
      height: 46,
      decoration: BoxDecoration(
        color: colors.groupedBackground,
        border: Border(top: BorderSide(color: colors.separator)),
      ),
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        children: [
          GestureDetector(
            onTap: onFormat,
            child: Text('Aa',
                style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w600,
                    color: colors.blue)),
          ),
          const SizedBox(width: 22),
          Icon(CupertinoIcons.camera, color: colors.blue, size: 24),
          const SizedBox(width: 22),
          Icon(CupertinoIcons.photo, color: colors.blue, size: 24),
          const SizedBox(width: 22),
          Icon(CupertinoIcons.doc, color: colors.blue, size: 24),
        ],
      ),
    );
  }
}
