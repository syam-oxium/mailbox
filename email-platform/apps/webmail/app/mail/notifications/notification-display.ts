import type { NotificationEvent } from '@email-platform/notifications';

/**
 * Client-safe display policy for browser notifications (CAP-NTF). Pure so it can be unit-tested
 * without a DOM — the component only supplies the current visibility.
 */

export interface DisplayContext {
  /** True when the tab is in the background (another tab, another window, minimised). */
  hidden: boolean;
}

/**
 * Whether an addressed event should raise an OS notification right now.
 *
 * Ambient events (a mail arriving, a huddle starting in a channel) only interrupt when the tab is
 * in the BACKGROUND — if the user is looking at the app they already see the inbox row or the
 * huddle banner, and a duplicate desktop popup is just noise.
 *
 * A direct invitation (`huddle.invited` — someone rang THIS user into a call) always shows, even
 * with the tab in front: the user may be reading mail in another part of the app, and a ring that
 * waits for them to switch tabs is a missed call.
 */
export function shouldDisplay(event: NotificationEvent, ctx: DisplayContext): boolean {
  if (event.kind === 'huddle.invited') return true;
  return ctx.hidden;
}

/**
 * Whether the login prompt should be rendered. Requires all three:
 *  • the browser supports notifications at all,
 *  • the user has not answered "Don't ask again" (server-side, per account),
 *  • the browser permission is still undecided — 'granted' needs no prompt, and 'denied' cannot be
 *    re-prompted by script, so nagging would be pointless.
 */
export function shouldShowPrompt(
  mayPrompt: boolean,
  permission: 'default' | 'granted' | 'denied' | 'unsupported',
): boolean {
  return mayPrompt && permission === 'default';
}
