/** Canonical email form used as the key for owners, shares, approvers and signers. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
