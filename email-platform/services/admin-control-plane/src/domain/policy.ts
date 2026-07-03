import { z } from 'zod';

/**
 * Org-wide mail policy (Doc-1 CAP-WAM / SYS-ADM-003). These knobs are tunable by admins, scoped to
 * the org or an OU. Validated, never free-form code.
 */
export const MailPolicySchema = z.object({
  sendingMode: z.enum(['direct', 'relay']).default('relay'),
  externalBannerEnabled: z.boolean().default(true),
  attachmentMaxBytes: z
    .number()
    .int()
    .positive()
    .default(25 * 1024 * 1024),
  blockedAttachmentExtensions: z.array(z.string()).default(['exe', 'js', 'scr', 'bat', 'jar']),
  dmarcRejectEnforced: z.boolean().default(true),
  retentionDays: z.number().int().positive().default(3650),
});
export type MailPolicy = z.infer<typeof MailPolicySchema>;

export const DEFAULT_POLICY: MailPolicy = MailPolicySchema.parse({});

export function applyPolicyPatch(current: MailPolicy, patch: Partial<MailPolicy>): MailPolicy {
  return MailPolicySchema.parse({ ...current, ...patch });
}
