import { NextResponse } from 'next/server';
import { platform, ensureSeeded } from '@app/lib/platform';
import {
  buildClaims,
  buildGuestEmail,
  generateGuestId,
  meetingConversationId,
  normalizeMeetingCode,
  sanitizeGuestName,
  signTicket,
} from '@email-platform/huddle';
import {
  TICKET_TTL_MS,
  iceServers,
  ticketSecret,
  wsUrl,
} from '@app/app/mail/chats/huddle/ticket-env';

export const dynamic = 'force-dynamic';

/**
 * PUBLIC guest-ticket mint for standalone meetings (the Meet-style "share the link with an outside
 * person" flow). No session: the meeting CODE is the credential (unguessable, never enumerable) and
 * the guest must supply a display name — exactly the Meet pre-join contract. The minted ticket
 * carries a synthetic `guest-<rand>@guest.meet` identity plus `{ name, guest: true }` claims, and is
 * bound to the `meeting:<code>` conversation ONLY — the gateway independently rejects a guest
 * ticket outside that namespace, so this surface can never open a chat conversation's huddle.
 * Guests are surfaced as "Unverified" in the roster/tiles by the `guest` flag on the wire.
 */
export async function POST(request: Request): Promise<NextResponse> {
  await ensureSeeded();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: 'Malformed request.' }, { status: 400 });
  }
  const { code: rawCode, name: rawName } = (body ?? {}) as { code?: unknown; name?: unknown };
  const code = typeof rawCode === 'string' ? normalizeMeetingCode(rawCode) : null;
  if (!code) {
    return NextResponse.json({ ok: false, message: 'Invalid meeting code.' }, { status: 400 });
  }
  const name = typeof rawName === 'string' ? sanitizeGuestName(rawName) : null;
  if (!name) {
    return NextResponse.json(
      { ok: false, message: 'Please enter your name to join.' },
      { status: 400 },
    );
  }
  try {
    const meeting = await platform.meetings.getByCode(code);
    if (!meeting) {
      // Same shape as the invalid-code reply: a probe learns nothing beyond "no meeting here".
      return NextResponse.json(
        { ok: false, message: 'This meeting does not exist.' },
        { status: 404 },
      );
    }
    const guestEmail = buildGuestEmail(generateGuestId());
    const now = Date.now();
    const claims = buildClaims(guestEmail, meetingConversationId(code), now, TICKET_TTL_MS, {
      name,
      guest: true,
    });
    const token = signTicket(claims, ticketSecret());
    return NextResponse.json({
      ok: true,
      guestEmail,
      name,
      ticket: {
        token,
        wsUrl: wsUrl(),
        iceServers: iceServers(guestEmail, now),
        kind: 'channel' as const,
      },
    });
  } catch {
    // Secret/config problems must not leak details to an unauthenticated caller.
    return NextResponse.json(
      { ok: false, message: 'Could not join the meeting.' },
      { status: 500 },
    );
  }
}
