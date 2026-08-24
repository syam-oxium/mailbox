'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { ComposeInitial } from '@app/components/compose-context';
import { inboxUnread, reportUnreadCount } from '@app/lib/desktop';

/**
 * The web app's half of the desktop integration (see apps/desktop).
 *
 * Two jobs, both no-ops in a browser tab:
 *
 *  1. Mirror the Inbox unread count onto the OS badge. The count is already computed server-side for
 *     the sidebar, so this costs no extra query — it just forwards what the layout rendered.
 *  2. Honour a `?compose=1&to=…` deep link. That is how a `mailto:` link anywhere on the machine
 *     ends up in this composer: the shell turns the mailto into this URL and loads it. The
 *     parameters are consumed once and then stripped, so a refresh or a back-navigation does not
 *     reopen the composer over what the user is reading.
 *
 * Rendered inside the mail shell rather than the layout so it can reach the compose API.
 */
export function DesktopBridge({
  folders,
  onCompose,
}: {
  folders: readonly { name: string; unread: number }[];
  onCompose: (initial?: ComposeInitial) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const unread = inboxUnread(folders);
  useEffect(() => {
    reportUnreadCount(unread);
  }, [unread]);

  // Guarded by a ref rather than state: React 18 runs effects twice in development, and without
  // this the composer would open, be closed by the user, and open again.
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current) return;
    if (searchParams.get('compose') !== '1') return;
    handled.current = true;

    const initial: ComposeInitial = {};
    const to = searchParams.get('to');
    if (to) initial.to = to;
    const cc = searchParams.get('cc');
    if (cc) initial.cc = cc;
    const subject = searchParams.get('subject');
    if (subject) initial.subject = subject;
    const body = searchParams.get('body');
    // A mailto body is plain text; the composer takes HTML, so newlines have to survive the trip.
    if (body) initial.body = escapeToHtml(body);

    onCompose(initial);

    const rest = new URLSearchParams(searchParams.toString());
    for (const key of ['compose', 'to', 'cc', 'bcc', 'subject', 'body']) rest.delete(key);
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [onCompose, pathname, router, searchParams]);

  return null;
}

/** Plain text → the HTML the rich-text composer expects, with markup neutralised. */
function escapeToHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r\n|\r|\n/g, '<br />');
}
