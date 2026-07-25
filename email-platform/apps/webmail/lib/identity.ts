import { platform } from './platform';
import { displayName } from './ui-helpers';

/** One selectable company document for the composer's "Attach company document" picker. */
export interface OrgDocSummary {
  id: string;
  filename: string;
  size: number;
}

/**
 * The signed-in user's resolved profile, assembled server-side from the shared identity store and
 * passed down the client tree (sidebar + composer). `name` always has a value (falls back to the
 * email's local-part); `designation`/`orgName` are empty strings when not configured.
 */
export interface WebmailIdentity {
  email: string;
  name: string;
  designation: string;
  orgName: string;
  /** Org website (normalized), used when rendering the company signature template. */
  orgWebsite: string;
  /** Raw org-wide signature template (with {{name}}/{{email}}/… placeholders); '' when unconfigured. */
  orgSignatureTemplate: string;
  /** Company documents the admin uploaded, offered in the composer's attach-document picker. */
  documents: OrgDocSummary[];
}

/**
 * Resolve the signed-in user's display identity for the mail chrome. Looks the user up by their
 * signed-in email in the shared identity repo for the real name + designation, and resolves the
 * ORGANISATION THE USER'S MAIL DOMAIN BELONGS TO (multi-org: each domain is assigned to one
 * organisation in admin; unassigned domains fall back to the default organisation) for the org
 * name, signature template, and shared documents. Everything is best-effort: a missing store,
 * user, or organisation degrades gracefully to sensible fallbacks (never throws).
 */
export async function resolveIdentity(email: string): Promise<WebmailIdentity> {
  const lower = email.toLowerCase();

  let name = '';
  let designation = '';
  try {
    const users = await platform.identity.service.listUsers();
    const self = users.find((u) => u.email.toLowerCase() === lower);
    if (self) {
      name = self.displayName?.trim() ?? '';
      designation = self.designation?.trim() ?? '';
    }
  } catch {
    /* store unavailable (local/demo) — fall back to the email below */
  }

  let orgName = '';
  let orgWebsite = '';
  let orgSignatureTemplate = '';
  let documents: OrgDocSummary[] = [];
  try {
    const org = await platform.identity.service.organizationForDomain(lower.split('@')[1] ?? '');
    orgName = org.name?.trim() ?? '';
    orgWebsite = org.website?.trim() ?? '';
    orgSignatureTemplate = org.signatureTemplate ?? '';
    documents = org.documents.map((d) => ({ id: d.id, filename: d.filename, size: d.sizeBytes }));
  } catch {
    /* org profile unavailable — no org name / documents / signature template */
  }

  return {
    email,
    name: name || displayName(email),
    designation,
    orgName,
    orgWebsite,
    orgSignatureTemplate,
    documents,
  };
}
