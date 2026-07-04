/**
 * Org signature template rendering (Doc-1 org identity). The admin authors ONE signature template
 * containing {{placeholders}}; each user's concrete signature is produced by substituting their own
 * identity here. Kept pure: no IO, no clock, no randomness — deterministic string→string.
 */

/** The identity fields a template may reference. Exported so the admin UI can render insert-buttons. */
export const SIGNATURE_TEMPLATE_VARIABLES = [
  'name',
  'email',
  'designation',
  'organization',
  'website',
] as const;

export type SignatureTemplateVariable = (typeof SIGNATURE_TEMPLATE_VARIABLES)[number];

export type SignatureTemplateVars = Partial<Record<SignatureTemplateVariable, string>>;

/** Fast membership check for the recognised keys (lower-cased). */
const KNOWN = new Set<string>(SIGNATURE_TEMPLATE_VARIABLES);

/**
 * Substitute {{name}}, {{email}}, {{designation}}, {{organization}}, {{website}} in `template` with
 * the matching `vars` value. Matching is case-insensitive and whitespace-tolerant, so `{{ Name }}`,
 * `{{NAME}}`, and `{{name}}` all resolve. Rules:
 *   - A recognised key with a value → the value.
 *   - A recognised key that is missing/undefined → '' (the placeholder is stripped).
 *   - An UNrecognised token (e.g. {{foo}}) → left untouched, so unrelated `{{ }}` text survives.
 */
export function renderSignatureTemplate(template: string, vars: SignatureTemplateVars): string {
  return template.replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    if (!KNOWN.has(key)) return match;
    return vars[key as SignatureTemplateVariable] ?? '';
  });
}
