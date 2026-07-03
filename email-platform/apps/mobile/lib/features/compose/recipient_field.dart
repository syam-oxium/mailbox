import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/models/email_address.dart';
import '../../state/providers.dart';
import '../../widgets/avatar.dart';

/// An Apple Mail recipient field: label, blue recipient tokens, a text input
/// with contact autocomplete, and a "+" to add from contacts.
class RecipientField extends ConsumerStatefulWidget {
  final String label;
  final List<String> initial;
  final bool autofocus;
  final bool showAddButton;
  final ValueChanged<List<String>> onChanged;

  const RecipientField({
    super.key,
    required this.label,
    required this.onChanged,
    this.initial = const [],
    this.autofocus = false,
    this.showAddButton = false,
  });

  @override
  ConsumerState<RecipientField> createState() => _RecipientFieldState();
}

class _RecipientFieldState extends ConsumerState<RecipientField> {
  late final List<String> _recipients = [...widget.initial];
  final _controller = TextEditingController();
  final _focus = FocusNode();
  String _query = '';

  @override
  void dispose() {
    _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _add(String email) {
    final trimmed = email.trim().replaceAll(RegExp(r'[,;]'), '');
    if (trimmed.isEmpty || _recipients.contains(trimmed)) return;
    setState(() {
      _recipients.add(trimmed);
      _controller.clear();
      _query = '';
    });
    widget.onChanged(List.unmodifiable(_recipients));
  }

  void _remove(String email) {
    setState(() => _recipients.remove(email));
    widget.onChanged(List.unmodifiable(_recipients));
  }

  void _onChanged(String value) {
    if (value.endsWith(' ') || value.endsWith(',')) {
      _add(value);
      return;
    }
    setState(() => _query = value.trim());
  }

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    final contacts = ref.watch(contactsProvider).value ?? const <EmailAddress>[];
    final suggestions = _query.isEmpty
        ? const <EmailAddress>[]
        : contacts
            .where((c) =>
                !_recipients.contains(c.email) &&
                ('${c.name} ${c.email}')
                    .toLowerCase()
                    .contains(_query.toLowerCase()))
            .take(4)
            .toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Text('${widget.label} ',
                    style: TextStyle(
                        fontSize: 16, color: colors.secondaryLabel)),
              ),
              Expanded(
                child: Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 6,
                  runSpacing: 4,
                  children: [
                    for (final r in _recipients) _Token(email: r, onRemove: () => _remove(r)),
                    IntrinsicWidth(
                      child: TextField(
                        controller: _controller,
                        focusNode: _focus,
                        autofocus: widget.autofocus,
                        keyboardType: TextInputType.emailAddress,
                        autocorrect: false,
                        style: TextStyle(fontSize: 16, color: colors.label),
                        cursorColor: colors.blue,
                        decoration: const InputDecoration(
                          isDense: true,
                          border: InputBorder.none,
                          contentPadding: EdgeInsets.zero,
                          constraints: BoxConstraints(minWidth: 40),
                        ),
                        onChanged: _onChanged,
                        onSubmitted: (v) {
                          if (v.trim().isNotEmpty) _add(v);
                        },
                      ),
                    ),
                  ],
                ),
              ),
              if (widget.showAddButton)
                Icon(CupertinoIcons.add_circled,
                    color: colors.secondaryLabel, size: 22),
            ],
          ),
        ),
        for (final s in suggestions) _SuggestionRow(
          contact: s,
          onTap: () => _add(s.email),
        ),
      ],
    );
  }
}

class _Token extends StatelessWidget {
  final String email;
  final VoidCallback onRemove;
  const _Token({required this.email, required this.onRemove});

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    // Show the local part / name-ish label for compactness.
    final label = email.contains('@') ? email.split('@').first : email;
    return GestureDetector(
      onTap: onRemove,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        decoration: BoxDecoration(
          color: colors.blue.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(6),
        ),
        child: Text(label,
            style: TextStyle(fontSize: 16, color: colors.blue)),
      ),
    );
  }
}

class _SuggestionRow extends StatelessWidget {
  final EmailAddress contact;
  final VoidCallback onTap;
  const _SuggestionRow({required this.contact, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
        child: Row(
          children: [
            Avatar(address: contact, size: 34),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(contact.displayName,
                      style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                          color: colors.label)),
                  Text(contact.email,
                      style: TextStyle(
                          fontSize: 13, color: colors.secondaryLabel)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
