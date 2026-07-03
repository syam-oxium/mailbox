import '../models/draft_message.dart';
import '../models/email_address.dart';
import '../models/folder.dart';
import '../models/message.dart';
import '../models/thread.dart';

/// Mail data boundary. UI/state code depends only on this interface, so the
/// mock and HTTP implementations are interchangeable.
abstract interface class MailRepository {
  /// All folders for the signed-in account, with unread counts.
  Future<List<Folder>> folders();

  /// Messages in a folder, newest first.
  Future<List<Message>> messages(String folderId);

  /// A full conversation by thread id.
  Future<Thread> thread(String threadId);

  /// Marks a message read/unread.
  Future<void> setRead(String messageId, {required bool read});

  /// Toggles the star flag and returns the new value.
  Future<bool> toggleStar(String messageId);

  /// Moves a message to another folder (archive/trash/junk/custom).
  Future<void> move(String messageId, String folderId);

  /// Known contacts for recipient autocomplete.
  Future<List<EmailAddress>> contacts();

  /// Sends a message; returns the persisted sent message.
  Future<Message> send(DraftMessage draft);
}
