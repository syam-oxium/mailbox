export interface StoredMessage {
  uid: number;
  sizeBytes: number;
  raw: string;
}

/** Read access to a mailbox's messages, used by the POP3/IMAP adapters (Doc-1 SYS-PROTO-002/003). */
export interface MailStorePort {
  list(mailboxId: string): Promise<StoredMessage[]>;
}

/** Verifies submission/retrieval credentials, returning the resolved mailbox id. */
export interface Authenticator {
  verify(user: string, pass: string): Promise<string | null>;
}
