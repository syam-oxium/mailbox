import type { NotificationCategories, NotificationPrefs } from './preferences';
import { normalizeEmail } from './preferences';

/**
 * The notification events the platform fans out to signed-in browsers (CAP-NTF).
 *
 * Every event is addressed to an explicit RECIPIENT LIST computed by the publisher (who already
 * knows the mailbox owner / conversation membership). The transport re-checks recipiency before
 * delivering, so an event can never reach a browser it was not addressed to — the same
 * authorize-per-recipient rule the chat SSE stream uses.
 *
 * `href` is supplied by the caller rather than derived here: routing is the web app's concern, and
 * keeping it out of the domain means the service never has to know a URL shape. For huddles the app
 * passes its auto-join deep link, which is what makes a notification click land straight in the call.
 */

/** What happened. The prefix before the dot maps onto a preference category. */
export type NotificationKind = 'mail.received' | 'huddle.started' | 'huddle.invited';

/** A fanned-out notification, already rendered to the text a browser notification will show. */
export interface NotificationEvent {
  id: string;
  kind: NotificationKind;
  /** ISO-8601 publish time. */
  ts: string;
  /** Normalized emails this event is addressed to. */
  recipients: readonly string[];
  /** Notification title (e.g. the sender, or "#general"). */
  title: string;
  /** Notification body preview. */
  body: string;
  /** In-app link opened when the notification is clicked. */
  href: string;
  /**
   * Collapse key. Two events with the same tag replace each other in the OS tray instead of
   * stacking, so a burst (five mails, or a huddle re-announced) shows one current notification.
   */
  tag: string;
}

/** The preference category that governs a kind. */
export function categoryOf(kind: NotificationKind): keyof NotificationCategories {
  return kind === 'mail.received' ? 'mail' : 'huddle';
}

/** Whether `email` is addressed by this event (case-insensitive). */
export function isRecipient(event: NotificationEvent, email: string): boolean {
  const me = normalizeEmail(email);
  return event.recipients.some((r) => normalizeEmail(r) === me);
}

/**
 * Whether the user's preferences allow this event through. A user who turned a category off still
 * receives nothing from it even though the event was addressed to them.
 */
export function isAllowedBy(prefs: NotificationPrefs, event: NotificationEvent): boolean {
  return prefs.categories[categoryOf(event.kind)];
}

/** Both gates a transport must pass before delivering an event to a given user. */
export function deliverableTo(
  event: NotificationEvent,
  email: string,
  prefs: NotificationPrefs,
): boolean {
  return isRecipient(event, email) && isAllowedBy(prefs, event);
}
