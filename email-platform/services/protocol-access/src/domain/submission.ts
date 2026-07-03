import { EmailAddress, ok, err, ValidationError, type Result } from '@email-platform/domain-core';

/** SMTP submission validation (Doc-1 SYS-PROTO-001). Authenticated submission only. */
export interface SubmissionPolicy {
  recipientsPerMessageCap: number;
  maxMessageBytes: number;
  /** If true, the From domain must match the authenticated user's domain (anti-spoofing). */
  enforceFromAlignment: boolean;
}

export interface SubmissionEnvelope {
  authenticatedUser: string; // full email of the submitting user
  from: string;
  to: string[];
  sizeBytes: number;
}

export function validateSubmission(
  env: SubmissionEnvelope,
  policy: SubmissionPolicy,
): Result<true, ValidationError> {
  const from = EmailAddress.parse(env.from);
  if (!from.ok) return err(new ValidationError('Invalid From address'));

  const auth = EmailAddress.parse(env.authenticatedUser);
  if (!auth.ok) return err(new ValidationError('Invalid authenticated user'));

  if (env.to.length === 0) return err(new ValidationError('No recipients'));
  if (env.to.length > policy.recipientsPerMessageCap) {
    return err(new ValidationError('Too many recipients'));
  }
  for (const r of env.to) {
    if (!EmailAddress.parse(r).ok) return err(new ValidationError(`Invalid recipient ${r}`));
  }
  if (env.sizeBytes > policy.maxMessageBytes) {
    return err(new ValidationError('Message exceeds size limit'));
  }
  if (
    policy.enforceFromAlignment &&
    from.value.domain.value.toLowerCase() !== auth.value.domain.value.toLowerCase()
  ) {
    return err(new ValidationError('From domain not aligned with authenticated user'));
  }
  return ok(true);
}
