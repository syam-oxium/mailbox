export type DomainVerificationStatus = 'pending' | 'verified';

/**
 * Domain ownership verification, issued and checked by our platform — no Google call (Doc-1
 * CAP-FND / SYS-FND-001). We mint a token; the owner publishes it as a DNS TXT; our verifier polls.
 */
export interface DomainRegistration {
  domain: string;
  token: string;
  status: DomainVerificationStatus;
  verifiedAt: string | null;
  /**
   * Per-domain DKIM material. The public key is published in DNS (the `p=` value); the private key
   * is retained server-side for signing outbound mail and is never exposed to clients.
   */
  dkim: {
    selector: string;
    publicKey: string;
    privateKey: string;
  };
}

export function verificationTxtRecord(reg: DomainRegistration): { name: string; value: string } {
  return { name: reg.domain, value: `email-platform-site-verification=${reg.token}` };
}
