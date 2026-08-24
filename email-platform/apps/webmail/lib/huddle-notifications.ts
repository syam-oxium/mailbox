import { normalizeEmail } from '@email-platform/chat';
import { platform } from '@app/lib/platform';
import { displayName } from '@app/lib/ui-helpers';
import { huddleJoinUrl } from '@app/app/mail/chats/huddle/ring';

/**
 * Browser-notification fan-out for huddles (CAP-NTF).
 *
 * Click targets are the AUTO-JOIN deep link (`?huddle=1`), which `chats-view` honours on arrival —
 * so clicking a huddle notification drops the user straight into the call rather than onto a page
 * where they still have to find a Join button.
 */

/** A conversation's display label for a notification title. */
function conversationLabel(kind: string, name: string | undefined): string {
  if (kind === 'channel') return `#${name ?? 'channel'}`;
  return name ?? 'Huddle';
}

/**
 * Announce that a huddle is live in `conversationId`.
 *
 * Called from the SFU→chat bridge after its lifecycle system message is posted. Start vs end is
 * decided SEMANTICALLY — by asking the huddle service whether a huddle is currently active — rather
 * than by matching the bridge's message text, so a wording change in the SFU can never turn the
 * notification into a false "huddle started" (or silence it).
 *
 * Recipients are the conversation's EXPLICIT members minus whoever is already in the call. Explicit
 * members (not `canSee`) is deliberate: a public channel is visible to the whole org, and notifying
 * everyone who *could* look at it would make every huddle a company-wide interruption.
 */
export async function announceHuddleStarted(conversationId: string): Promise<void> {
  const [conversation, huddle] = await Promise.all([
    platform.chat.getConversation(conversationId),
    platform.huddle.activeForConversation(conversationId),
  ]);
  // No live huddle ⇒ this was the "Huddle ended" message. Nothing to announce.
  if (!conversation || !huddle) return;

  const inCall = new Set(
    huddle.participants.filter((p) => p.leftAt == null).map((p) => normalizeEmail(p.email)),
  );
  const recipients = conversation.memberEmails
    .map(normalizeEmail)
    .filter((email) => email && !inCall.has(email));
  if (recipients.length === 0) return;

  const where = conversationLabel(conversation.kind, conversation.name);
  platform.notifications.publish({
    kind: 'huddle.started',
    recipients,
    title: where,
    body: 'A huddle just started — click to join',
    href: huddleJoinUrl(conversationId),
    // One notification per conversation: a huddle re-announced replaces rather than stacks.
    tag: `huddle:${conversationId}`,
  });
}

/**
 * Announce that `targetEmail` has been rung into the huddle in `conversationId`. This is a DIRECT
 * invitation, so it is the one notification kind that shows even with the tab in the foreground —
 * the user may be reading mail elsewhere in the app, and a ring they only see after switching tabs
 * is a missed call.
 */
export async function announceHuddleInvite(
  conversationId: string,
  inviterEmail: string,
  targetEmail: string,
): Promise<void> {
  const conversation = await platform.chat.getConversation(conversationId);
  if (!conversation) return;
  const where = conversationLabel(conversation.kind, conversation.name);
  platform.notifications.publish({
    kind: 'huddle.invited',
    recipients: [targetEmail],
    title: `${displayName(inviterEmail)} is inviting you to a huddle`,
    body: `Join the huddle in ${where}`,
    href: huddleJoinUrl(conversationId),
    tag: `huddle-invite:${conversationId}`,
  });
}
