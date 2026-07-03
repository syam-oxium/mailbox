import '../models/attachment.dart';
import '../models/draft_message.dart';
import '../models/email_address.dart';
import '../models/folder.dart';
import '../models/message.dart';
import '../models/thread.dart';
import 'mail_repository.dart';
import 'mock_data.dart';

/// In-memory [MailRepository] backed by [MockData]. Mutations replace list
/// entries with new immutable copies rather than editing in place.
class MockMailRepository implements MailRepository {
  final List<Message> _messages;
  int _sentCounter = 0;

  MockMailRepository() : _messages = MockData.seedMessages();

  Future<void> get _latency =>
      Future<void>.delayed(const Duration(milliseconds: 250));

  bool _inFolder(Message m, String folderId) =>
      folderId == 'starred' ? m.isStarred : m.folderId == folderId;

  @override
  Future<List<Folder>> folders() async {
    await _latency;
    return MockData.baseFolders().map((f) {
      final inFolder = _messages.where((m) => _inFolder(m, f.id));
      return f.copyWith(
        totalCount: inFolder.length,
        unreadCount: inFolder.where((m) => !m.isRead).length,
      );
    }).toList(growable: false);
  }

  @override
  Future<List<Message>> messages(String folderId) async {
    await _latency;
    final list = _messages.where((m) => _inFolder(m, folderId)).toList()
      ..sort((a, b) => b.date.compareTo(a.date));
    return List.unmodifiable(list);
  }

  @override
  Future<Thread> thread(String threadId) async {
    await _latency;
    final msgs = _messages.where((m) => m.threadId == threadId).toList()
      ..sort((a, b) => a.date.compareTo(b.date));
    if (msgs.isEmpty) {
      return Thread(id: threadId, subject: '(no subject)', messages: const []);
    }
    return Thread(id: threadId, subject: msgs.first.subject, messages: msgs);
  }

  int _indexOf(String messageId) =>
      _messages.indexWhere((m) => m.id == messageId);

  @override
  Future<void> setRead(String messageId, {required bool read}) async {
    final i = _indexOf(messageId);
    if (i != -1) _messages[i] = _messages[i].copyWith(isRead: read);
  }

  @override
  Future<bool> toggleStar(String messageId) async {
    final i = _indexOf(messageId);
    if (i == -1) return false;
    final next = !_messages[i].isStarred;
    _messages[i] = _messages[i].copyWith(isStarred: next);
    return next;
  }

  @override
  Future<void> move(String messageId, String folderId) async {
    final i = _indexOf(messageId);
    if (i != -1) _messages[i] = _messages[i].copyWith(folderId: folderId);
  }

  @override
  Future<List<EmailAddress>> contacts() async {
    await _latency;
    return MockData.contacts();
  }

  @override
  Future<Message> send(DraftMessage draft) async {
    await _latency;
    _sentCounter++;
    final to = draft.to
        .map((e) => EmailAddress(name: '', email: e))
        .toList(growable: false);
    final cc = draft.cc
        .map((e) => EmailAddress(name: '', email: e))
        .toList(growable: false);
    final sent = Message(
      id: 'sent-${DateTime.now().millisecondsSinceEpoch}-$_sentCounter',
      threadId: draft.inReplyToThreadId ?? 'thread-$_sentCounter',
      folderId: 'sent',
      from: MockData.account.address,
      to: to,
      cc: cc,
      subject: draft.subject.isEmpty ? '(no subject)' : draft.subject,
      snippet: draft.body.length > 100
          ? draft.body.substring(0, 100)
          : draft.body,
      body: draft.body,
      date: DateTime.now(),
      isRead: true,
      attachments: const <Attachment>[],
    );
    _messages.add(sent);
    return sent;
  }
}
