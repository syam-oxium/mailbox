import '../api/api_client.dart';
import '../models/draft_message.dart';
import '../models/email_address.dart';
import '../models/folder.dart';
import '../models/message.dart';
import '../models/thread.dart';
import 'mail_repository.dart';

/// Real mail data against the gateway.
///
/// Expected endpoints (to be implemented on the gateway):
///   GET  /folders                       -> [ Folder ]
///   GET  /folders/{id}/messages         -> [ Message ]  (or { items: [...] })
///   GET  /threads/{id}                  -> Thread
///   POST /messages/{id}/read            -> { }          body: { read: bool }
///   POST /messages/{id}/star            -> { starred: bool }
///   POST /messages/{id}/move            -> { }          body: { folderId }
///   GET  /contacts                      -> [ EmailAddress ]
///   POST /messages                      -> Message      body: DraftMessage
class HttpMailRepository implements MailRepository {
  final ApiClient _api;

  HttpMailRepository(this._api);

  @override
  Future<List<Folder>> folders() async {
    final list = await _api.getList('/folders');
    return list
        .whereType<Map<String, dynamic>>()
        .map(Folder.fromJson)
        .toList(growable: false);
  }

  @override
  Future<List<Message>> messages(String folderId) async {
    final list = await _api.getList('/folders/$folderId/messages');
    return list
        .whereType<Map<String, dynamic>>()
        .map(Message.fromJson)
        .toList(growable: false);
  }

  @override
  Future<Thread> thread(String threadId) async {
    final data = await _api.getJson('/threads/$threadId');
    return Thread.fromJson(data);
  }

  @override
  Future<void> setRead(String messageId, {required bool read}) async {
    await _api.postJson('/messages/$messageId/read', body: {'read': read});
  }

  @override
  Future<bool> toggleStar(String messageId) async {
    final data = await _api.postJson('/messages/$messageId/star');
    return data['starred'] as bool? ?? false;
  }

  @override
  Future<void> move(String messageId, String folderId) async {
    await _api.postJson('/messages/$messageId/move', body: {'folderId': folderId});
  }

  @override
  Future<List<EmailAddress>> contacts() async {
    final list = await _api.getList('/contacts');
    return list
        .whereType<Map<String, dynamic>>()
        .map(EmailAddress.fromJson)
        .toList(growable: false);
  }

  @override
  Future<Message> send(DraftMessage draft) async {
    final data = await _api.postJson('/messages', body: draft.toJson());
    return Message.fromJson(data);
  }
}
