import 'package:flutter_test/flutter_test.dart';
import 'package:grovia_mail/data/models/draft_message.dart';
import 'package:grovia_mail/data/repositories/mock_mail_repository.dart';

void main() {
  late MockMailRepository repo;

  setUp(() => repo = MockMailRepository());

  test('inbox reports the correct unread count', () async {
    final folders = await repo.folders();
    final inbox = folders.firstWhere((f) => f.id == 'inbox');
    expect(inbox.totalCount, 6);
    expect(inbox.unreadCount, 2);
  });

  test('messages are returned newest-first', () async {
    final messages = await repo.messages('inbox');
    for (var i = 0; i < messages.length - 1; i++) {
      expect(
        messages[i].date.isAfter(messages[i + 1].date) ||
            messages[i].date.isAtSameMomentAs(messages[i + 1].date),
        isTrue,
      );
    }
  });

  test('setRead lowers the unread count', () async {
    final inboxMessages = await repo.messages('inbox');
    final unread = inboxMessages.firstWhere((m) => !m.isRead);
    await repo.setRead(unread.id, read: true);

    final folders = await repo.folders();
    expect(folders.firstWhere((f) => f.id == 'inbox').unreadCount, 1);
  });

  test('toggleStar flips the flag and updates the starred folder', () async {
    final before = await repo.messages('starred');
    expect(before.length, 1);

    final inbox = await repo.messages('inbox');
    final unstarred = inbox.firstWhere((m) => !m.isStarred);
    final now = await repo.toggleStar(unstarred.id);
    expect(now, isTrue);

    final after = await repo.messages('starred');
    expect(after.length, 2);
  });

  test('send appends the message to the Sent folder', () async {
    final before = await repo.messages('sent');
    final sent = await repo.send(const DraftMessage(
      to: ['friend@example.com'],
      subject: 'Hello',
      body: 'Testing send',
    ));

    expect(sent.folderId, 'sent');
    expect(sent.from.email, 'you@grovia.app');

    final after = await repo.messages('sent');
    expect(after.length, before.length + 1);
  });

  test('thread groups messages by threadId in chronological order', () async {
    final thread = await repo.thread('t1');
    expect(thread.messages.length, greaterThanOrEqualTo(2));
    for (var i = 0; i < thread.messages.length - 1; i++) {
      expect(
        thread.messages[i].date
            .isBefore(thread.messages[i + 1].date.add(const Duration(seconds: 1))),
        isTrue,
      );
    }
  });
}
