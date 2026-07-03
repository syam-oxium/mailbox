import { z } from 'zod';

/**
 * Versioned event contracts for the async mail path (Doc-1 §11.5). Modules publish/consume these
 * over the message bus; the schema here is the boundary — never another module's internal types.
 */

export const EventEnvelopeSchema = z.object({
  id: z.string().uuid(),
  type: z.string(),
  occurredAt: z.string().datetime(),
  correlationId: z.string(),
  /** Idempotency key — consumers must dedupe on this (Doc-1 §12.6). */
  idempotencyKey: z.string(),
  payload: z.unknown(),
});
export type EventEnvelope = z.infer<typeof EventEnvelopeSchema>;

export const AuthVerdictSchema = z.object({
  spf: z.enum(['pass', 'fail', 'softfail', 'neutral', 'none', 'temperror', 'permerror']),
  dkim: z.enum(['pass', 'fail', 'none']),
  dmarc: z.enum(['pass', 'fail', 'none']),
  aligned: z.boolean(),
});
export type AuthVerdict = z.infer<typeof AuthVerdictSchema>;

export const InboundMessageReceivedSchema = z.object({
  messageId: z.string(),
  mailFrom: z.string(),
  rcptTo: z.array(z.string()).min(1),
  rawSize: z.number().int().nonnegative(),
  receivedAt: z.string().datetime(),
  authVerdict: AuthVerdictSchema,
});
export type InboundMessageReceived = z.infer<typeof InboundMessageReceivedSchema>;

export const MessageClassificationSchema = z.enum([
  'clean',
  'spam',
  'phishing',
  'malware',
  'quarantine',
]);
export type MessageClassification = z.infer<typeof MessageClassificationSchema>;

export const MessageClassifiedSchema = z.object({
  messageId: z.string(),
  classification: MessageClassificationSchema,
  score: z.number(),
  reasons: z.array(z.string()),
});
export type MessageClassified = z.infer<typeof MessageClassifiedSchema>;

export const MessageFiledSchema = z.object({
  messageId: z.string(),
  mailboxId: z.string(),
  folder: z.string(),
});
export type MessageFiled = z.infer<typeof MessageFiledSchema>;

export const OutboundMessageQueuedSchema = z.object({
  messageId: z.string(),
  from: z.string(),
  to: z.array(z.string()).min(1),
  scheduledAt: z.string().datetime().optional(),
});
export type OutboundMessageQueued = z.infer<typeof OutboundMessageQueuedSchema>;

export const DeliveryOutcomeSchema = z.object({
  messageId: z.string(),
  recipient: z.string(),
  outcome: z.enum(['delivered', 'deferred', 'bounced']),
  smtpCode: z.number().int().optional(),
  detail: z.string().optional(),
});
export type DeliveryOutcome = z.infer<typeof DeliveryOutcomeSchema>;

export const AssignmentChangedSchema = z.object({
  conversationId: z.string(),
  sharedMailboxId: z.string(),
  assigneeUserId: z.string().nullable(),
  actorUserId: z.string(),
  at: z.string().datetime(),
});
export type AssignmentChanged = z.infer<typeof AssignmentChangedSchema>;

export const CollisionDetectedSchema = z.object({
  conversationId: z.string(),
  sharedMailboxId: z.string(),
  userId: z.string(),
  activity: z.enum(['viewing', 'replying']),
  at: z.string().datetime(),
});
export type CollisionDetected = z.infer<typeof CollisionDetectedSchema>;

/** Registry mapping event type -> payload schema, for runtime validation at boundaries. */
export const EventSchemas = {
  'mail.inbound.received': InboundMessageReceivedSchema,
  'mail.inbound.classified': MessageClassifiedSchema,
  'mail.message.filed': MessageFiledSchema,
  'mail.outbound.queued': OutboundMessageQueuedSchema,
  'mail.delivery.outcome': DeliveryOutcomeSchema,
  'smb.assignment.changed': AssignmentChangedSchema,
  'smb.collision.detected': CollisionDetectedSchema,
} as const;

export type EventType = keyof typeof EventSchemas;
