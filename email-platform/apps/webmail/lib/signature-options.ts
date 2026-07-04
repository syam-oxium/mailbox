import type { SignatureView } from '@app/components/signature-manager';

/** Stable synthetic id for the org-wide "Company signature" entry in the composer's picker. */
export const COMPANY_SIGNATURE_ID = 'company';
/** Stable synthetic id for the explicit "no signature" choice. */
export const NO_SIGNATURE_ID = 'none';

/** One selectable entry in the composer's signature picker (personal, company, or none). */
export interface SignatureOption {
  id: string;
  name: string;
  /** HTML to seed; empty string for the "None" option. */
  html: string;
}

/**
 * Inputs the composer needs to build its signature picker and pick a starting selection. `signatures`
 * are the user's personal signatures; `defaultSignatureId` is their personal default (if any);
 * `companySignatureHtml` is the org template already rendered for this user (empty ⇒ no company sig).
 */
export interface SignatureSourceData {
  signatures: SignatureView[];
  defaultSignatureId: string | null;
  companySignatureHtml: string;
}

/**
 * Build the ordered option list for the composer's signature picker: the Company signature (only
 * when a rendered company template exists), then each personal signature, then an explicit None. The
 * company entry is synthetic (per-render HTML, not a stored Signature) so it carries a stable id.
 */
export function buildSignatureOptions({
  signatures,
  companySignatureHtml,
}: SignatureSourceData): SignatureOption[] {
  const options: SignatureOption[] = [];
  if (companySignatureHtml) {
    options.push({
      id: COMPANY_SIGNATURE_ID,
      name: 'Company signature',
      html: companySignatureHtml,
    });
  }
  for (const sig of signatures) {
    options.push({ id: sig.id, name: sig.name, html: sig.html });
  }
  options.push({ id: NO_SIGNATURE_ID, name: 'None', html: '' });
  return options;
}

/**
 * Choose which signature is selected when a NEW compose opens. Precedence:
 *   1. the user's personal default signature (if it still exists), else
 *   2. the Company signature, when a rendered company template exists, else
 *   3. None.
 * Returns the id of the chosen option (always present in `buildSignatureOptions` output).
 */
export function defaultSignatureSelection({
  signatures,
  defaultSignatureId,
  companySignatureHtml,
}: SignatureSourceData): string {
  if (defaultSignatureId && signatures.some((s) => s.id === defaultSignatureId)) {
    return defaultSignatureId;
  }
  if (companySignatureHtml) return COMPANY_SIGNATURE_ID;
  return NO_SIGNATURE_ID;
}

/** Resolve the seeded signature HTML for a given selection id (empty string when None/unknown). */
export function signatureHtmlFor(options: SignatureOption[], id: string): string {
  return options.find((o) => o.id === id)?.html ?? '';
}
