import 'package:flutter/cupertino.dart';
import 'package:flutter_quill/flutter_quill.dart';

import '../../core/theme.dart';

/// The Apple Mail "Format" panel: B/I/U/S, font, size ±, color, lists,
/// alignment, and indent — driving a [QuillController].
class FormatPanel extends StatefulWidget {
  final QuillController controller;
  final VoidCallback onClose;

  const FormatPanel({super.key, required this.controller, required this.onClose});

  @override
  State<FormatPanel> createState() => _FormatPanelState();
}

class _FormatPanelState extends State<FormatPanel> {
  static const _sizes = ['13', '15', '17', '20', '24', '30'];
  static const _colors = [
    '#000000',
    '#FF3B30',
    '#FF9500',
    '#34C759',
    '#007AFF',
    '#5856D6',
  ];
  int _colorIndex = 4;

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_onChange);
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onChange);
    super.dispose();
  }

  void _onChange() => setState(() {});

  Map<String, Attribute> get _active =>
      widget.controller.getSelectionStyle().attributes;

  void _toggle(Attribute attr) {
    final has = _active.containsKey(attr.key);
    widget.controller
        .formatSelection(has ? Attribute.clone(attr, null) : attr);
    setState(() {});
  }

  void _apply(Attribute? attr) {
    if (attr != null) widget.controller.formatSelection(attr);
    setState(() {});
  }

  void _bumpSize(int delta) {
    final current = _active['size']?.value?.toString();
    var idx = _sizes.indexOf(current ?? '17');
    if (idx == -1) idx = 2;
    idx = (idx + delta).clamp(0, _sizes.length - 1);
    _apply(Attribute.fromKeyValue('size', _sizes[idx]));
  }

  void _cycleColor() {
    _colorIndex = (_colorIndex + 1) % _colors.length;
    _apply(Attribute.fromKeyValue('color', _colors[_colorIndex]));
  }

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    final a = _active;

    return Container(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
      decoration: BoxDecoration(
        color: colors.groupedBackground,
        border: Border(top: BorderSide(color: colors.separator)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Text('Format',
                  style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                      color: colors.label)),
              const Spacer(),
              GestureDetector(
                onTap: widget.onClose,
                child: Container(
                  width: 30,
                  height: 30,
                  decoration:
                      BoxDecoration(color: colors.fill, shape: BoxShape.circle),
                  child: Icon(CupertinoIcons.xmark,
                      size: 15, color: colors.secondaryLabel),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          // B / I / U / S
          Row(
            children: [
              _pill(child: const Text('B', style: _bold),
                  selected: a.containsKey('bold'),
                  onTap: () => _toggle(Attribute.bold)),
              const SizedBox(width: 8),
              _pill(child: const Text('I', style: _italic),
                  selected: a.containsKey('italic'),
                  onTap: () => _toggle(Attribute.italic)),
              const SizedBox(width: 8),
              _pill(child: const Text('U', style: _underline),
                  selected: a.containsKey('underline'),
                  onTap: () => _toggle(Attribute.underline)),
              const SizedBox(width: 8),
              _pill(child: const Text('S', style: _strike),
                  selected: a.containsKey('strike'),
                  onTap: () => _toggle(Attribute.strikeThrough)),
            ],
          ),
          const SizedBox(height: 10),
          // Font · size − + · color
          Row(
            children: [
              Expanded(
                flex: 3,
                child: _bar(
                  onTap: () {},
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text('Default Font',
                          style: TextStyle(fontSize: 15, color: colors.label)),
                      const SizedBox(width: 6),
                      Icon(CupertinoIcons.chevron_up_chevron_down,
                          size: 15, color: colors.secondaryLabel),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 8),
              _iconPill(CupertinoIcons.minus, () => _bumpSize(-1)),
              const SizedBox(width: 8),
              _iconPill(CupertinoIcons.plus, () => _bumpSize(1)),
              const SizedBox(width: 8),
              GestureDetector(
                onTap: _cycleColor,
                child: Container(
                  width: 40,
                  height: 40,
                  decoration: const BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: SweepGradient(colors: [
                      Color(0xFFFF3B30),
                      Color(0xFFFF9500),
                      Color(0xFFFFCC00),
                      Color(0xFF34C759),
                      Color(0xFF007AFF),
                      Color(0xFF5856D6),
                      Color(0xFFFF2D55),
                      Color(0xFFFF3B30),
                    ]),
                  ),
                  child: Center(
                    child: Container(
                      width: 15,
                      height: 15,
                      decoration: BoxDecoration(
                        color: colors.card,
                        shape: BoxShape.circle,
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          // Lists · alignment
          Row(
            children: [
              _iconPill(CupertinoIcons.list_bullet, () => _toggle(Attribute.ul),
                  selected: a['list']?.value == 'bullet'),
              const SizedBox(width: 8),
              _iconPill(CupertinoIcons.list_number, () => _toggle(Attribute.ol),
                  selected: a['list']?.value == 'ordered'),
              const Spacer(),
              _iconPill(CupertinoIcons.text_alignleft,
                  () => _apply(Attribute.leftAlignment),
                  selected: a['align']?.value == 'left' ||
                      !a.containsKey('align')),
              const SizedBox(width: 8),
              _iconPill(CupertinoIcons.text_aligncenter,
                  () => _apply(Attribute.centerAlignment),
                  selected: a['align']?.value == 'center'),
              const SizedBox(width: 8),
              _iconPill(CupertinoIcons.text_alignright,
                  () => _apply(Attribute.rightAlignment),
                  selected: a['align']?.value == 'right'),
            ],
          ),
          const SizedBox(height: 10),
          // Indent
          Row(
            children: [
              _iconPill(CupertinoIcons.decrease_indent,
                  () => widget.controller.indentSelection(false)),
              const SizedBox(width: 8),
              _iconPill(CupertinoIcons.increase_indent,
                  () => widget.controller.indentSelection(true)),
              const Spacer(),
            ],
          ),
        ],
      ),
    );
  }

  Widget _pill({
    required Widget child,
    required bool selected,
    required VoidCallback onTap,
  }) {
    final colors = AppColors.of(context);
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          height: 40,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: selected ? colors.blue.withValues(alpha: 0.18) : colors.card,
            borderRadius: BorderRadius.circular(9),
          ),
          child: DefaultTextStyle.merge(
            style: TextStyle(color: colors.label, fontSize: 18),
            child: child,
          ),
        ),
      ),
    );
  }

  Widget _bar({required Widget child, required VoidCallback onTap}) {
    final colors = AppColors.of(context);
    return GestureDetector(
      onTap: onTap,
      child: Container(
        height: 40,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: colors.card,
          borderRadius: BorderRadius.circular(9),
        ),
        child: child,
      ),
    );
  }

  Widget _iconPill(IconData icon, VoidCallback onTap, {bool selected = false}) {
    final colors = AppColors.of(context);
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 44,
        height: 40,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: selected ? colors.blue.withValues(alpha: 0.18) : colors.card,
          borderRadius: BorderRadius.circular(9),
        ),
        child: Icon(icon, size: 20, color: colors.label),
      ),
    );
  }
}

const _bold = TextStyle(fontWeight: FontWeight.w700);
const _italic = TextStyle(fontStyle: FontStyle.italic);
const _underline = TextStyle(decoration: TextDecoration.underline);
const _strike = TextStyle(decoration: TextDecoration.lineThrough);
