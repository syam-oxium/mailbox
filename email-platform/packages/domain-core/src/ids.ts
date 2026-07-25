import { randomUUID } from 'node:crypto';

/** Branded ID helper so a MailboxId can never be passed where a MessageId is expected. */
export type Branded<T, B extends string> = T & { readonly __brand: B };

export type MailboxId = Branded<string, 'MailboxId'>;
export type MessageId = Branded<string, 'MessageId'>;
export type ThreadId = Branded<string, 'ThreadId'>;
export type UserId = Branded<string, 'UserId'>;
export type FolderId = Branded<string, 'FolderId'>;
export type LabelId = Branded<string, 'LabelId'>;
export type OrgUnitId = Branded<string, 'OrgUnitId'>;
export type OrganizationId = Branded<string, 'OrganizationId'>;

export const newId = <B extends string>(): Branded<string, B> => randomUUID() as Branded<string, B>;

export const asId = <B extends string>(value: string): Branded<string, B> =>
  value as Branded<string, B>;
