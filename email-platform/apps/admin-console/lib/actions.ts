'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { Role } from '@email-platform/contracts';
import type { OrganizationId, UserId } from '@email-platform/domain-core';
import {
  DEFAULT_ORGANIZATION_ID,
  DEFAULT_WELCOME_SUBJECT,
  DEFAULT_WELCOME_TEMPLATE,
  domainOrgId,
} from '@email-platform/identity-directory';
import { randomToken } from '@email-platform/crypto';
import { sanitizeEmailHtml } from '@email-platform/ui';
import { platform } from './platform';
import { getActor, setSessionCookie, clearSessionCookie } from './session';
import { deliverWelcomeMail } from './welcome-mail';
import type { ActionResult } from './action-types';

/**
 * Build a strong, hand-offable temporary password (min 12 chars). randomToken gives us the entropy;
 * we splice in a fixed set of character classes so the result always clears common complexity rules
 * and is easy for an admin to read aloud when handing it over. The user must change it on first login.
 */
function generateTempPassword(): string {
  const core = randomToken(9); // 12 base64url chars of entropy
  return `Mb${core}9!`;
}

function issueSessionFor(
  userId: string,
  email: string,
  roles: Role[],
  phishingResistant: boolean,
): void {
  const session = platform.sessions.issue({ userId, email, roles, phishingResistant });
  setSessionCookie(session.token);
}

/** UI-ADM-005: complete the genesis first-run, sign the new super-admin in, go to the console. */
export async function runGenesis(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    const password = String(formData.get('password') ?? '');
    if (password.length < 8) {
      return { ok: false, message: 'Choose an admin password of at least 8 characters.' };
    }
    const admin = await platform.identity.service.bootstrapGenesis({
      email: String(formData.get('email') ?? ''),
      displayName: String(formData.get('displayName') ?? ''),
      phishingResistant2sv: formData.get('factor') === 'on',
      recoveryContact: String(formData.get('recoveryContact') ?? ''),
    });
    await platform.credentials.setPassword(admin.email, password);
    issueSessionFor(admin.id, admin.email, admin.roles, admin.phishingResistant2sv);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Genesis failed' };
  }
  redirect('/dashboard');
}

export async function login(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const users = await platform.identity.service.listUsers();
  const user = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  // Generic message either way — never reveal whether the address exists (anti-enumeration).
  if (!user || user.status !== 'active' || !(await platform.credentials.verify(email, password))) {
    return { ok: false, message: 'Invalid email or password.' };
  }
  issueSessionFor(user.id, user.email, user.roles, user.phishingResistant2sv);
  // Provisioned/reset accounts must set a fresh password before reaching the console.
  redirect(user.mustChangePassword === true ? '/change-password' : '/dashboard');
}

export async function logout(): Promise<void> {
  clearSessionCookie();
  redirect('/login');
}

export async function createUser(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    const roleValue = String(formData.get('role') ?? 'user') as Role;
    const localPart = String(formData.get('localPart') ?? '').trim();
    const domain = String(formData.get('domain') ?? '').trim();
    if (localPart === '' || /[@\s]/.test(localPart)) {
      return { ok: false, message: 'Enter a mailbox name without spaces or "@".' };
    }
    if (domain === '') {
      return { ok: false, message: 'Choose a verified domain for the mailbox.' };
    }
    const email = `${localPart}@${domain}`;

    // The admin may type an initial password or ask the server to generate a strong one. Either way
    // the new user is flagged (in identity.createUser) to change it on first login.
    const generate = formData.get('generate') === 'on';
    const password = generate ? generateTempPassword() : String(formData.get('password') ?? '');
    if (!generate && password.length < 8) {
      return { ok: false, message: 'Set an initial password of at least 8 characters.' };
    }

    const designation = String(formData.get('designation') ?? '').trim();
    const created = await platform.identity.service.createUser(actor, {
      email,
      displayName: String(formData.get('displayName') ?? ''),
      roles: [roleValue],
      // Optional job title; the service omits it entirely when blank.
      ...(designation ? { designation } : {}),
    });
    await platform.credentials.setPassword(created.email, password);
    // Per-organisation welcome email (best-effort — creation already succeeded). 'skipped' means
    // the org disabled it or no inbound secret is configured; only a real failure is surfaced.
    const welcome = await deliverWelcomeMail({
      email: created.email,
      displayName: created.displayName,
      ...(designation ? { designation } : {}),
    }).catch(() => 'failed' as const);
    revalidatePath('/users');
    return {
      ok: true,
      message:
        `Mailbox created for ${created.email}. Hand over the password below — the user must change it on first login.` +
        (welcome === 'failed' ? ' (The welcome email could not be delivered.)' : ''),
      password,
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not create user' };
  }
}

/**
 * Admin-driven password reset: issue a NEW temporary password, re-arm the forced-change flag, and
 * return the temp password so the admin can hand it over. The user must change it again on next login.
 */
export async function resetUserPassword(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    const userId = String(formData.get('userId') ?? '') as UserId;
    const email = String(formData.get('email') ?? '').trim();
    if (userId === '' || email === '') {
      return { ok: false, message: 'Missing user reference.' };
    }
    const temp = generateTempPassword();
    await platform.credentials.setPassword(email, temp);
    await platform.identity.service.setMustChangePassword(actor, userId, true);
    revalidatePath('/users');
    return {
      ok: true,
      message: `New temporary password for ${email}. Hand over the password below — the user must change it on next login.`,
      password: temp,
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not reset password' };
  }
}

/**
 * Self-serve forced password change. The caller proved identity via their own session; we update the
 * credential, clear the forced-change flag, then send them into the console.
 */
export async function changePassword(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  if (password.length < 8) {
    return { ok: false, message: 'Choose a new password of at least 8 characters.' };
  }
  if (password !== confirm) {
    return { ok: false, message: 'The two passwords do not match.' };
  }
  try {
    await platform.credentials.setPassword(actor.email, password);
    await platform.identity.service.completePasswordChange(actor.userId as UserId);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not change password' };
  }
  redirect('/dashboard');
}

export async function startDomainVerification(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    // Which organisation the domain belongs to; an absent/blank field means the default org.
    const orgId = String(formData.get('orgId') ?? '').trim();
    const reg = await platform.identity.service.startDomainVerification(
      actor,
      String(formData.get('domain') ?? ''),
      ...(orgId ? [orgId as OrganizationId] : []),
    );
    revalidatePath('/domains');
    // Re-adding an existing domain is idempotent and NEVER reassigns it — say so instead of
    // letting the picker's choice look applied when it wasn't.
    const requested = (orgId || DEFAULT_ORGANIZATION_ID) as OrganizationId;
    const kept =
      domainOrgId(reg) !== requested
        ? ' This domain was already registered and stays with its current organisation — use Move on its card to reassign it.'
        : '';
    return {
      ok: true,
      message: `Publish TXT "email-platform-site-verification=${reg.token}"${kept}`,
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not start verification' };
  }
}

export async function checkDomain(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    const { records, allVerified } = await platform.identity.service.checkDnsRecords(
      actor,
      String(formData.get('domain') ?? ''),
    );
    const ok = records.filter((r) => r.status === 'verified').length;
    revalidatePath('/domains');
    return {
      ok: allVerified,
      message: allVerified
        ? `All ${records.length} records verified.`
        : `${ok}/${records.length} records verified — see the table for details.`,
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not check records' };
  }
}

/** Largest company document we accept (10 MB) — guards the upload against oversized files. */
const MAX_ORG_DOCUMENT_BYTES = 10 * 1024 * 1024;

/**
 * Create an additional organisation (name + optional website), then jump straight into its
 * settings page so the admin can finish the profile (signature template, documents, domains).
 */
export async function createOrganisation(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  let orgId = '';
  try {
    const name = String(formData.get('name') ?? '').trim();
    if (name === '') {
      return { ok: false, message: 'Enter the organisation name.' };
    }
    const org = await platform.identity.service.createOrganization(actor, {
      name,
      website: String(formData.get('website') ?? '').trim(),
    });
    orgId = org.id;
    revalidatePath('/organisation');
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not create organisation' };
  }
  redirect(`/organisation/${orgId}`);
}

/**
 * Delete an organisation (guarded in the identity service: never the default one, and never while
 * domains are still assigned to it). On success the admin lands back on the organisations list.
 */
export async function deleteOrganisation(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    const orgId = String(formData.get('orgId') ?? '').trim();
    if (orgId === '') {
      return { ok: false, message: 'Missing organisation reference.' };
    }
    await platform.identity.service.deleteOrganization(actor, orgId as OrganizationId);
    revalidatePath('/organisation');
    revalidatePath('/domains');
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not delete organisation' };
  }
  redirect('/organisation');
}

/** Move a registered domain to another organisation (guarded in the identity service). */
export async function moveDomain(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    const domain = String(formData.get('domain') ?? '').trim();
    const orgId = String(formData.get('orgId') ?? '').trim();
    if (domain === '' || orgId === '') {
      return { ok: false, message: 'Missing domain or organisation reference.' };
    }
    await platform.identity.service.assignDomainOrganization(
      actor,
      domain,
      orgId as OrganizationId,
    );
    revalidatePath('/domains');
    revalidatePath('/organisation');
    return { ok: true, message: `Moved ${domain}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not move domain' };
  }
}

/**
 * Update an organisation's name + website (guarded in the identity service); the target org rides
 * along as a hidden `orgId` field. When the form carries a `signatureTemplate` (the company
 * signature editor), it is sanitised with the shared email sanitiser and forwarded too.
 * {{variables}} are plain text, so they survive sanitisation untouched. The field is only
 * forwarded when present, so the details form (which omits it) never wipes the template.
 */
export async function updateOrg(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    const orgId = String(formData.get('orgId') ?? '').trim();
    if (orgId === '') {
      return { ok: false, message: 'Missing organisation reference.' };
    }
    const name = String(formData.get('name') ?? '').trim();
    if (name === '') {
      return { ok: false, message: 'Enter your organisation name.' };
    }
    const rawTemplate = formData.get('signatureTemplate');
    await platform.identity.service.updateOrganization(actor, orgId as OrganizationId, {
      name,
      website: String(formData.get('website') ?? '').trim(),
      ...(rawTemplate === null
        ? {}
        : { signatureTemplate: sanitizeEmailHtml(String(rawTemplate)) }),
    });
    revalidatePath('/organisation');
    revalidatePath(`/organisation/${orgId}`);
    return { ok: true, message: 'Organisation details saved.' };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not save organisation' };
  }
}

/** Loose HTML/text normalization for "did the admin actually change the default?" comparisons. */
function normalizeForDefaultCompare(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, '<br>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Save one organisation's welcome-email settings (enabled toggle + subject + body) through the
 * dedicated service write path — it must work on an UNNAMED organisation (the fresh-install
 * default), so no other profile field rides along or is required. The body is sanitised with the
 * shared email sanitiser; plain-text {{variables}} survive sanitisation. Values that still equal
 * the platform defaults are stored as '' (the "use the default" sentinel), so organisations that
 * never customised keep following future improvements to the defaults.
 */
export async function updateWelcomeEmail(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    const orgId = String(formData.get('orgId') ?? '').trim();
    if (orgId === '') {
      return { ok: false, message: 'Missing organisation reference.' };
    }
    const subject = String(formData.get('welcomeSubject') ?? '').trim();
    const template = sanitizeEmailHtml(String(formData.get('welcomeTemplate') ?? ''));
    const isDefaultSubject = subject === DEFAULT_WELCOME_SUBJECT.trim();
    const isDefaultTemplate =
      normalizeForDefaultCompare(template) ===
      normalizeForDefaultCompare(sanitizeEmailHtml(DEFAULT_WELCOME_TEMPLATE));
    await platform.identity.service.updateWelcomeSettings(actor, orgId as OrganizationId, {
      welcomeEnabled: formData.get('welcomeEnabled') === 'on',
      welcomeSubject: isDefaultSubject ? '' : subject,
      welcomeTemplate: isDefaultTemplate ? '' : template,
    });
    revalidatePath('/organisation');
    revalidatePath(`/organisation/${orgId}`);
    return { ok: true, message: 'Welcome email saved.' };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not save welcome email' };
  }
}

/**
 * Upload a company document to one organisation: read the posted file into bytes, enforce a
 * non-empty ~10MB cap, then hand the bytes + metadata to the identity service (which stores the
 * blob and appends its metadata to that organisation).
 */
export async function uploadOrgDocument(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    const orgId = String(formData.get('orgId') ?? '').trim();
    if (orgId === '') {
      return { ok: false, message: 'Missing organisation reference.' };
    }
    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, message: 'Choose a file to upload.' };
    }
    if (file.size > MAX_ORG_DOCUMENT_BYTES) {
      return { ok: false, message: 'File is too large — the limit is 10 MB.' };
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    await platform.identity.service.addOrgDocument(actor, orgId as OrganizationId, {
      filename: file.name,
      contentType: file.type || 'application/octet-stream',
      bytes,
    });
    revalidatePath(`/organisation/${orgId}`);
    return { ok: true, message: `Uploaded ${file.name}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not upload document' };
  }
}

/** Remove one organisation's company document (bytes + metadata) by id. */
export async function deleteOrgDocument(orgId: string, id: string): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    await platform.identity.service.removeOrgDocument(actor, orgId as OrganizationId, id);
    revalidatePath(`/organisation/${orgId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not delete document' };
  }
}

export async function updatePolicy(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    await platform.admin.updatePolicy(actor, {
      sendingMode: String(formData.get('sendingMode') ?? 'relay') as 'relay' | 'direct',
      dmarcRejectEnforced: formData.get('dmarcRejectEnforced') === 'on',
      externalBannerEnabled: formData.get('externalBannerEnabled') === 'on',
    });
    revalidatePath('/policy');
    return { ok: true, message: 'Policy saved.' };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not update policy' };
  }
}
