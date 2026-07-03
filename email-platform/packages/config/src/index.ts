import { z } from 'zod';

/**
 * 12-factor typed config (Doc-1 §12.9, SYS-ARCH-004). Validate at startup; fail fast on bad
 * config. Org-tunable knobs (sending mode F2, retention, quotas) live in deploy/config-templates
 * and are surfaced here as a validated schema, not code edits.
 */
export const SendingModeSchema = z.enum(['direct', 'relay']);
export type SendingMode = z.infer<typeof SendingModeSchema>;

export const PlatformConfigSchema = z.object({
  org: z.object({
    name: z.string().min(1),
    primaryDomain: z.string().min(1),
  }),
  sending: z
    .object({
      mode: SendingModeSchema.default('relay'),
      relayHost: z.string().optional(),
      perMailboxDailyCap: z.coerce.number().int().positive().default(2000),
      recipientsPerMessageCap: z.coerce.number().int().positive().default(500),
    })
    .default({}),
  retention: z
    .object({
      defaultDays: z.coerce.number().int().positive().default(3650),
      quarantineDays: z.coerce.number().int().positive().default(30),
    })
    .default({}),
  quotas: z
    .object({
      perMailboxBytes: z.coerce
        .number()
        .int()
        .positive()
        .default(32 * 1024 * 1024 * 1024),
    })
    .default({}),
  features: z.record(z.string(), z.boolean()).default({}),
});
export type PlatformConfig = z.infer<typeof PlatformConfigSchema>;

export class ConfigError extends Error {}

export function loadConfig(raw: unknown): PlatformConfig {
  const parsed = PlatformConfigSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConfigError(`Invalid platform config: ${parsed.error.message}`);
  }
  return parsed.data;
}

export function loadConfigFromEnv(env: NodeJS.ProcessEnv = process.env): PlatformConfig {
  return loadConfig({
    org: {
      name: env.ORG_NAME ?? 'Example Org',
      primaryDomain: env.ORG_DOMAIN ?? 'acme.test',
    },
    sending: {
      mode: env.SENDING_MODE ?? 'relay',
      relayHost: env.RELAY_HOST,
      perMailboxDailyCap: env.PER_MAILBOX_DAILY_CAP,
      recipientsPerMessageCap: env.RECIPIENTS_PER_MESSAGE_CAP,
    },
    retention: {
      defaultDays: env.RETENTION_DEFAULT_DAYS,
      quarantineDays: env.QUARANTINE_DAYS,
    },
    quotas: { perMailboxBytes: env.PER_MAILBOX_BYTES },
    features: {},
  });
}
