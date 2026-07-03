import 'package:flutter_test/flutter_test.dart';
import 'package:grovia_mail/core/formatting.dart';
import 'package:grovia_mail/data/models/attachment.dart';
import 'package:grovia_mail/data/models/draft_message.dart';
import 'package:grovia_mail/data/models/email_address.dart';
import 'package:grovia_mail/data/models/message.dart';

void main() {
  group('EmailAddress', () {
    test('initials use both name parts', () {
      const a = EmailAddress(name: 'Ava Bennett', email: 'ava@grovia.app');
      expect(a.initials, 'AB');
    });

    test('initials fall back to first letter for a single word', () {
      const a = EmailAddress(name: 'GitHub', email: 'x@y.com');
      expect(a.initials, 'G');
    });

    test('displayName falls back to email when name is empty', () {
      const a = EmailAddress(name: '', email: 'x@y.com');
      expect(a.displayName, 'x@y.com');
      expect(a.initials, 'X');
    });

    test('equality is by name + email', () {
      const a = EmailAddress(name: 'A', email: 'a@b.com');
      const b = EmailAddress(name: 'A', email: 'a@b.com');
      expect(a, equals(b));
    });
  });

  group('Attachment.humanSize', () {
    test('formats megabytes with one decimal', () {
      const att = Attachment(
        id: '1',
        filename: 'f.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1483264,
      );
      expect(att.humanSize, '1.4 MB');
    });

    test('formats bytes without decimals', () {
      const att = Attachment(
        id: '2',
        filename: 'f.txt',
        mimeType: 'text/plain',
        sizeBytes: 512,
      );
      expect(att.humanSize, '512 B');
    });
  });

  group('DraftMessage.parseRecipients', () {
    test('splits on commas and semicolons and trims', () {
      final result =
          DraftMessage.parseRecipients('a@b.com, c@d.com; e@f.com ');
      expect(result, ['a@b.com', 'c@d.com', 'e@f.com']);
    });

    test('drops empty entries', () {
      expect(DraftMessage.parseRecipients(' , ; '), isEmpty);
    });
  });

  group('formatListDate', () {
    test('shows a time for messages from today', () {
      final now = DateTime(2026, 7, 2, 15, 40);
      final result = formatListDate(now, now: now);
      expect(result.contains(':'), isTrue);
    });

    test('shows "Yesterday" for the previous day', () {
      final now = DateTime(2026, 7, 2, 9, 0);
      final yesterday = DateTime(2026, 7, 1, 22, 0);
      expect(formatListDate(yesterday, now: now), 'Yesterday');
    });
  });

  group('Message.fromJson', () {
    test('parses addresses and defaults safely', () {
      final m = Message.fromJson({
        'id': 'm1',
        'from': {'name': 'Ava', 'email': 'ava@grovia.app'},
        'to': [
          {'email': 'you@grovia.app'}
        ],
        'subject': 'Hi',
        'date': '2026-07-01T10:00:00Z',
      });
      expect(m.id, 'm1');
      expect(m.from.email, 'ava@grovia.app');
      expect(m.to.length, 1);
      expect(m.subject, 'Hi');
      expect(m.isRead, isFalse);
    });
  });
}
