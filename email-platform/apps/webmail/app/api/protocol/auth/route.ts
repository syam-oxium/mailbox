import { hashPassword, verifyPassword } from '@email-platform/crypto';
import { metrics } from '@email-platform/observability';
import { ensureSeeded, platform } from '@app/lib/platform';
import { authorizeProtocolRequest } from '@app/lib/protocol-secret';

export const dynamic = 'force-dynamic';

/**
 * A throwaway scrypt hash, minted once per process: when the address is unknown (or ineligible)
 * we still verify the supplied password against THIS, so "no such user" and "wrong password" cost
 * the same ~45 ms. Without it, the fast-fail path is a timing oracle that lets a POP3/SMTP client
 * enumerate which addresses exist.
 */
let dummyHash: Promise<string> | null = null;
const getDummyHash = (): Promise<string> => (dummyHash ??= hashPassword('protocol-timing-filler'));

/**
 * Credential check for the protocol-access daemon (POP3 USER/PASS and SMTP AUTH). The gate is the
 * same as webmail login: the address must belong to a provisioned ACTIVE user AND the password must
 * verify — plus one protocol-specific rule: an account still on its admin-issued temporary password
 * (mustChangePassword) is refused until the user signs in to webmail and sets their own.
 *
 * Every failure mode returns the same `{ ok: false }` (and burns the same scrypt work) so the
 * response never distinguishes "no such user" from "wrong password".
 */
export async function POST(request: Request): Promise<Response> {
  if (!authorizeProtocolRequest(request)) return new Response('unauthorized', { status: 401 });
  // Demo/dev profile only (no-op in production): make sure the seeded account exists even when the
  // first thing that ever touches this deployment is a mail app, not a browser.
  await ensureSeeded();

  let payload: { user?: unknown; pass?: unknown };
  try {
    payload = (await request.json()) as { user?: unknown; pass?: unknown };
  } catch {
    return new Response('bad request', { status: 400 });
  }
  const user = typeof payload.user === 'string' ? payload.user.trim().toLowerCase() : '';
  const pass = typeof payload.pass === 'string' ? payload.pass : '';
  if (!user || !pass) return Response.json({ ok: false });

  const users = await platform.identity.service.listUsers();
  const match = users.find((u) => u.email.toLowerCase() === user);
  const eligible = Boolean(match && match.status === 'active' && !match.mustChangePassword);
  let verified = false;
  if (eligible) {
    verified = await platform.credentials.verify(user, pass);
  } else {
    await verifyPassword(pass, await getDummyHash());
  }
  if (!verified) {
    metrics.counter('protocol_auth_failed_total').inc();
    return Response.json({ ok: false });
  }
  return Response.json({ ok: true, email: user });
}
