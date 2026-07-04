/**
 * Organization profile (Doc-1 org identity). A SINGLE tenant-wide record — name, website, and any
 * supporting documents the admin uploads (registration certificates, letterheads, etc.). Kept pure:
 * no IO here. Blob bytes live in the OrgDocumentBlobStore; only metadata is modeled below.
 */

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
}

/** Empty starting profile — merged over on read so legacy/partial files pick up new fields. */
export const DEFAULT_ORGANIZATION: OrganizationProfile = {
  name: '',
  website: '',
  documents: [],
  signatureTemplate: '',
};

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
