import { randomUUID } from 'node:crypto';
import { renderWelcomeEmail } from '@email-platform/identity-directory';
import { platform } from './platform';

/**
 * Deliver the organisation's welcome email to a freshly created mailbox. Webmail is the SOLE
 * mailbox writer, so delivery goes through its internal /api/inbound endpoint (the same contract
 * the inbound SMTP daemon uses), authenticated with the shared INBOUND_SECRET.
 *
 * Best-effort by design: user creation must never fail because a welcome email could not be sent.
 *   - 'sent'    → delivered into the new mailbox
 *   - 'skipped' → welcome disabled for the organisation, or no INBOUND_SECRET configured
 *                 (local dev without a webmail process) — nothing to surface to the admin
 *   - 'failed'  → delivery was attempted and did not succeed — the caller notes it in the UI
 *
 * Env is read per call, not at module scope: route handlers and server actions are separate
 * bundles, so module-level snapshots are the pattern that has silently broken before.
 */
export async function deliverWelcomeMail(user: {
  email: string;
  displayName: string;
  designation?: string;
}): Promise<'sent' | 'skipped' | 'failed'> {
  const secret = process.env.INBOUND_SECRET?.trim();
  if (!secret) return 'skipped';
  const url = process.env.WEBMAIL_INBOUND_URL?.trim() || 'http://127.0.0.1:3000/api/inbound';

  try {
    const domain = user.email.split('@')[1] ?? '';
    const org = await platform.identity.service.organizationForDomain(domain);
    const rendered = renderWelcomeEmail(org, {
      name: user.displayName || user.email,
      email: user.email,
      ...(user.designation ? { designation: user.designation } : {}),
    });
    if (!rendered) return 'skipped';

    const res = await fetch(url, {
      method: 'POST',
      // Bounded: a wedged webmail (TCP accepted, no response) must not hold the Create-user
      // action hostage — the admin still needs the temp password the action's result carries.
      signal: AbortSignal.timeout(5000),
      headers: { 'content-type': 'application/json', 'x-inbound-secret': secret },
      body: JSON.stringify({
        // A system sender on the user's own domain — display-only, never a provisioned mailbox.
        from: `welcome@${domain}`,
        to: [user.email],
        subject: rendered.subject,
        body: rendered.html,
        messageIdHeader: `welcome-${randomUUID()}@${domain || 'threadmail'}`,
      }),
    });
    if (!res.ok) return 'failed';
    // The route drops recipients without an active mailbox instead of erroring — treat a
    // zero-delivery response as a failure so the admin learns the welcome mail did not land.
    const outcome = (await res.json().catch(() => null)) as { delivered?: number } | null;
    return outcome && outcome.delivered === 0 ? 'failed' : 'sent';
  } catch {
    return 'failed';
  }
}
