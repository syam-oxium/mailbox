/**
 * Normalize an email for stable comparison/keys (trimmed + lowercased). Used to bind an editor-image
 * blob to its uploader on upload and to compare against the signed-in actor when serving, so the two
 * sides never drift (a casing/whitespace difference must not lock a user out of their own image, nor
 * let one slip through). Kept local to webmail to avoid a cross-service import of the identical helper.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
