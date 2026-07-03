export * from './domain/submission';
export * from './application/pop3';
export type { MailStorePort, Authenticator, StoredMessage } from './ports/outbound/store';
export { InMemoryMailStore, InMemoryAuthenticator } from './adapters/outbound/in-memory';
