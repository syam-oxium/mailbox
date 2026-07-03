import '../models/account.dart';
import '../models/attachment.dart';
import '../models/email_address.dart';
import '../models/folder.dart';
import '../models/message.dart';

/// In-memory fixtures backing the mock repositories.
class MockData {
  const MockData._();

  static const account = Account(
    id: 'me',
    email: 'you@grovia.app',
    displayName: 'You',
  );

  static const _you = EmailAddress(name: 'You', email: 'you@grovia.app');
  static const _ava =
      EmailAddress(name: 'Ava Bennett', email: 'ava@grovia.app');
  static const _marcus =
      EmailAddress(name: 'Marcus Lee', email: 'marcus@northwind.io');
  static const _priya =
      EmailAddress(name: 'Priya Shah', email: 'priya@acme.co');
  static const _team =
      EmailAddress(name: 'Grovia Team', email: 'team@grovia.app');
  static const _github =
      EmailAddress(name: 'GitHub', email: 'noreply@github.com');

  /// A fresh, mutable list of seed messages (newest first is applied by the repo).
  static List<Message> seedMessages() {
    final now = DateTime.now();
    DateTime ago(Duration d) => now.subtract(d);

    return [
      Message(
        id: 'm1',
        threadId: 't1',
        folderId: 'inbox',
        from: _ava,
        to: const [_you],
        subject: 'Q3 launch plan — review needed',
        snippet:
            'Hi! I put together the launch timeline and would love your eyes on the milestones before Friday.',
        body:
            'Hi,\n\nI put together the Q3 launch timeline and would love your eyes on the milestones before Friday. The deck covers positioning, the rollout phases, and the metrics we\'ll track in week one.\n\nA couple of open questions:\n  • Do we soft-launch to the beta cohort first?\n  • Who owns the release notes?\n\nThanks,\nAva',
        date: ago(const Duration(hours: 1, minutes: 12)),
        isRead: false,
        isStarred: true,
        attachments: const [
          Attachment(
            id: 'a1',
            filename: 'Q3-launch-plan.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 1_483_264,
          ),
          Attachment(
            id: 'a2',
            filename: 'timeline.png',
            mimeType: 'image/png',
            sizeBytes: 384_120,
          ),
        ],
      ),
      Message(
        id: 'm2',
        threadId: 't2',
        folderId: 'inbox',
        from: _marcus,
        to: const [_you],
        cc: const [_priya],
        subject: 'Contract renewal',
        snippet:
            'Following up on the renewal — the updated terms are attached. Let me know if the pricing works.',
        body:
            'Hey,\n\nFollowing up on the renewal. The updated terms are attached. The main change is the move to annual billing with a 12% discount.\n\nLet me know if the pricing works and I\'ll send over the paperwork.\n\nBest,\nMarcus',
        date: ago(const Duration(hours: 4)),
        isRead: false,
        attachments: const [
          Attachment(
            id: 'a3',
            filename: 'renewal-terms.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 902_530,
          ),
        ],
      ),
      Message(
        id: 'm3',
        threadId: 't3',
        folderId: 'inbox',
        from: _github,
        to: const [_you],
        subject: '[grovia/mailbox] CI passed on main',
        snippet: 'All checks have passed for commit ad70ec4.',
        body:
            'All checks have passed for commit ad70ec4 on branch main.\n\n✓ build\n✓ test\n✓ lint\n\nView the run on GitHub.',
        date: ago(const Duration(hours: 7)),
        isRead: true,
      ),
      Message(
        id: 'm4',
        threadId: 't1',
        folderId: 'inbox',
        from: _you,
        to: const [_ava],
        subject: 'Re: Q3 launch plan — review needed',
        snippet: 'Looks strong. I think we should soft-launch to beta first.',
        body:
            'Looks strong overall.\n\nMy take: yes, soft-launch to the beta cohort first — it de-risks the metrics. I can own the release notes.\n\nWill review the deck in detail tonight.',
        date: ago(const Duration(minutes: 40)),
        isRead: true,
      ),
      Message(
        id: 'm5',
        threadId: 't4',
        folderId: 'inbox',
        from: _team,
        to: const [_you],
        subject: 'Welcome to Grovia Mail 🎉',
        snippet:
            'Your mailbox is ready. Here are a few tips to get the most out of it.',
        body:
            'Welcome aboard!\n\nYour Grovia mailbox is ready. A few tips:\n  • Swipe or tap the star to flag important mail.\n  • Pull down to refresh any folder.\n  • Tap the pencil to compose.\n\nHappy emailing,\nThe Grovia Team',
        date: ago(const Duration(days: 1, hours: 2)),
        isRead: true,
      ),
      Message(
        id: 'm6',
        threadId: 't5',
        folderId: 'inbox',
        from: _priya,
        to: const [_you],
        subject: 'Lunch next week?',
        snippet: 'Are you around Tuesday or Wednesday? Would love to catch up.',
        body:
            'Hey! It\'s been too long. Are you around Tuesday or Wednesday next week for lunch? Would love to catch up.\n\nPriya',
        date: ago(const Duration(days: 2, hours: 5)),
        isRead: true,
      ),
      // Sent
      Message(
        id: 's1',
        threadId: 't6',
        folderId: 'sent',
        from: _you,
        to: const [_marcus],
        subject: 'Re: Contract renewal',
        snippet: 'Thanks Marcus — annual billing works for us.',
        body:
            'Thanks Marcus — annual billing works for us. Please send the paperwork and I\'ll get it signed this week.',
        date: ago(const Duration(hours: 3, minutes: 30)),
        isRead: true,
      ),
      // Draft
      Message(
        id: 'd1',
        threadId: 't7',
        folderId: 'drafts',
        from: _you,
        to: const [_priya],
        subject: 'Re: Lunch next week?',
        snippet: 'Tuesday works great — how about',
        body: 'Tuesday works great — how about 12:30 at the usual place?',
        date: ago(const Duration(days: 1, hours: 20)),
        isRead: true,
      ),
    ];
  }

  /// Contacts for recipient autocomplete.
  static List<EmailAddress> contacts() => const [
        _ava,
        _marcus,
        _priya,
        _team,
        EmailAddress(name: 'Sam Lee', email: 'sam.lee@northwind.io'),
        EmailAddress(name: 'Jordan Wells', email: 'jordan@acme.co'),
        EmailAddress(name: 'Nadia Rahman', email: 'nadia@grovia.app'),
        EmailAddress(name: 'Chris Okafor', email: 'chris.okafor@acme.co'),
        EmailAddress(name: 'Elena Vasquez', email: 'elena@northwind.io'),
      ];

  /// Static folder definitions; counts are recomputed by the repository.
  static List<Folder> baseFolders() => const [
        Folder(id: 'inbox', name: 'Inbox', type: FolderType.inbox),
        Folder(id: 'starred', name: 'Starred', type: FolderType.starred),
        Folder(id: 'sent', name: 'Sent', type: FolderType.sent),
        Folder(id: 'drafts', name: 'Drafts', type: FolderType.drafts),
        Folder(id: 'archive', name: 'Archive', type: FolderType.archive),
        Folder(id: 'spam', name: 'Spam', type: FolderType.spam),
        Folder(id: 'trash', name: 'Trash', type: FolderType.trash),
      ];
}
