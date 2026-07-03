import 'package:intl/intl.dart';

/// Formats a message timestamp the way a mail list does:
/// time for today, "Yesterday", weekday within the last week, else a date.
String formatListDate(DateTime date, {DateTime? now}) {
  final current = now ?? DateTime.now();
  final localDate = date.toLocal();
  final today = DateTime(current.year, current.month, current.day);
  final that = DateTime(localDate.year, localDate.month, localDate.day);
  final diffDays = today.difference(that).inDays;

  if (diffDays == 0) return DateFormat.jm().format(localDate); // 3:40 PM
  if (diffDays == 1) return 'Yesterday';
  if (diffDays < 7) return DateFormat.EEEE().format(localDate); // Tuesday
  if (localDate.year == current.year) {
    return DateFormat.MMMd().format(localDate); // Jun 24
  }
  return DateFormat.yMMMd().format(localDate); // Jun 24, 2025
}

/// Full timestamp for a message header, e.g. "Jun 24, 2026, 3:40 PM".
String formatFullDate(DateTime date) =>
    DateFormat.yMMMd().add_jm().format(date.toLocal());
