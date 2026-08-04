/**
 * Per-organisation welcome email (sent when a new mailbox is created under one of the org's
 * domains). The admin customises subject + body per organisation; empty fields fall back to the
 * platform defaults below. Kept pure: deterministic string→string rendering, no IO — delivery is
 * the caller's concern (the admin console POSTs the rendered mail to webmail's inbound endpoint,
 * the sole mailbox writer).
 */
import type { Organization } from './organization';
import { renderSignatureTemplate, type SignatureTemplateVars } from './signature-template';

/** Used when an organisation has not customised the subject ({{variables}} allowed). */
export const DEFAULT_WELCOME_SUBJECT = 'Welcome to {{organization}}';

/** Used when an organisation has not customised the body (same {{variable}} set as signatures). */
export const DEFAULT_WELCOME_TEMPLATE = [
  '<p>Hi {{name}},</p>',
  '<p>Your mailbox <strong>{{email}}</strong> is ready. Sign in with the password your administrator handed you — you will be asked to set your own on first login.</p>',
  '<p>Welcome aboard!<br/>{{organization}}</p>',
].join('');

/** The new user's identity, substituted into the subject and body. */
export interface WelcomeRecipient {
  name: string;
  email: string;
  designation?: string;
}

/** Minimal HTML entity escape for values substituted into an HTML body. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Render the organisation's welcome email for one new user, or null when the organisation has
 * welcome emails disabled. Variable values are HTML-escaped for the BODY (a display name like
 * "Ana <Costa e Silva>" must render literally, not parse as a tag the mail sanitiser strips) but
 * substituted raw into the SUBJECT, which mail clients always treat as plain text. A blank
 * rendered subject (e.g. `{{organization}}` with an unnamed org) falls back to a plain "Welcome".
 */
export function renderWelcomeEmail(
  org: Organization,
  recipient: WelcomeRecipient,
): { subject: string; html: string } | null {
  if (!org.welcomeEnabled) return null;
  const vars: SignatureTemplateVars = {
    name: recipient.name,
    email: recipient.email,
    designation: recipient.designation ?? '',
    organization: org.name,
    website: org.website,
  };
  const htmlVars: SignatureTemplateVars = Object.fromEntries(
    Object.entries(vars).map(([key, value]) => [key, escapeHtml(value ?? '')]),
  );
  const subject = renderSignatureTemplate(org.welcomeSubject || DEFAULT_WELCOME_SUBJECT, vars)
    .replace(/\s+/g, ' ')
    .trim();
  const html = renderSignatureTemplate(org.welcomeTemplate || DEFAULT_WELCOME_TEMPLATE, htmlVars);
  return { subject: subject || 'Welcome', html };
}
