export * from './domain/submission';
export * from './application/pop3';
export type {
  Authenticator,
  MaildropLocks,
  MaildropMessage,
  MailStorePort,
  ParsedSubmission,
  SubmitPort,
} from './ports/outbound/store';
export { SubmissionRejectedError } from './ports/outbound/store';
export {
  CapturingSubmitPort,
  InMemoryAuthenticator,
  InMemoryMaildropLocks,
  InMemoryMailStore,
  type SeededMessage,
} from './adapters/outbound/in-memory';
export { WebmailGateway, type WebmailGatewayConfig } from './adapters/outbound/webmail-gateway';
export {
  createPop3Server,
  type Pop3Server,
  type Pop3ServerOptions,
  type TlsMaterial,
} from './adapters/inbound/pop3-server';
export {
  bucketRecipients,
  createSubmissionServer,
  toParsedSubmission,
  type SubmissionDeps,
  type SubmissionServer,
  type SubmissionServerOptions,
} from './adapters/inbound/submission-server';
export {
  ensureSelfSignedCert,
  loadTlsMaterial,
  watchTlsMaterial,
  type LoadedTls,
  type TlsEnv,
} from './adapters/inbound/tls-material';
export { AuthThrottle } from './adapters/inbound/auth-throttle';
