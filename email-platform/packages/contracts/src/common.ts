import { z } from 'zod';

export const PageRequestSchema = z.object({
  cursor: z.string().optional(),
  limit: z.number().int().min(1).max(200).default(50),
});
export type PageRequest = z.infer<typeof PageRequestSchema>;

export const PageResponseSchema = <T extends z.ZodTypeAny>(item: T) =>
  z.object({
    items: z.array(item),
    nextCursor: z.string().nullable(),
    total: z.number().int().nonnegative().optional(),
  });

/** A role grant scoped to an org unit (least privilege — Doc-1 CAP-SEC/CAP-WAM). */
export const RoleSchema = z.enum([
  'super_admin',
  'delegated_admin',
  'supervisor',
  'agent',
  'compliance_officer',
  'user',
]);
export type Role = z.infer<typeof RoleSchema>;
