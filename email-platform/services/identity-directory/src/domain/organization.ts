/**
 * Organization identity (Doc-1). A deployment hosts one or more organisations, each with its own
 * name, website, signature template, and supporting documents the admin uploads (registration
 * certificates, letterheads, etc.). Kept pure: no IO here. Blob bytes live in the
 * OrgDocumentBlobStore; only metadata is modeled below.
 */
import { asId, type OrganizationId } from '@email-platform/domain-core';

export type { OrganizationId };

/** Metadata for one uploaded organization document. The bytes are stored separately, keyed by id. */
export interface OrgDocument {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface OrganizationProfile {
  name: string;
  website: string;
  documents: OrgDocument[];
  /**
   * Org-wide signature template (raw HTML with {{name}}/{{email}}/… placeholders). The admin authors
   * it once; each user's signature is produced by substituting their own identity via
   * renderSignatureTemplate. Empty string ⇒ no org template configured.
   */
  signatureTemplate: string;
  /** Send a welcome email to every newly created mailbox under this organisation's domains. */
  welcomeEnabled: boolean;
  /** Welcome email subject ({{variables}} allowed). Empty string ⇒ the platform default subject. */
  welcomeSubject: string;
  /**
   * Welcome email body (raw HTML with {{name}}/{{email}}/… placeholders, same variable set as the
   * signature template). Empty string ⇒ the platform default body.
   */
  welcomeTemplate: string;
}

/** Empty starting profile — merged over on read so legacy/partial files pick up new fields. */
export const DEFAULT_ORGANIZATION: OrganizationProfile = {
  name: '',
  website: '',
  documents: [],
  signatureTemplate: '',
  welcomeEnabled: true,
  welcomeSubject: '',
  welcomeTemplate: '',
};

/**
 * Merge a stored organisation over the profile defaults so records persisted BEFORE a field
 * existed (e.g. the welcome-email fields) read back complete. Every service read path applies
 * this — the keyed file store returns records verbatim, unlike the legacy single-profile reader.
 */
export function withOrganizationDefaults(org: Organization): Organization {
  return { ...DEFAULT_ORGANIZATION, ...org };
}

/** A stored organisation: the profile fields plus its identity + creation metadata. */
export interface Organization extends OrganizationProfile {
  id: OrganizationId;
  /** ISO creation timestamp; '' for the implicit default organisation until its first save. */
  createdAt: string;
}

/**
 * Every deployment implicitly has this organisation from day one — it is what the pre-multi-org
 * singleton profile migrates onto, and what domains registered without an explicit organisation
 * belong to. It exists lazily (like the old singleton): reads see it even before its first save.
 */
export const DEFAULT_ORGANIZATION_ID: OrganizationId = asId<'OrganizationId'>('org-default');

/** The implicit default organisation before anything was saved for it (fresh object each call). */
export function defaultOrganization(): Organization {
  return { id: DEFAULT_ORGANIZATION_ID, ...DEFAULT_ORGANIZATION, createdAt: '' };
}

/**
 * Normalize a website value for storage: trims surrounding whitespace and, when a bare host is
 * given (no scheme), prefixes `https://`. An empty/whitespace-only value normalizes to '' (no
 * website). Purely syntactic — does not resolve or fetch the URL.
 */
export function normalizeWebsite(website: string): string {
  const trimmed = website.trim();
  if (trimmed === '') return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}
