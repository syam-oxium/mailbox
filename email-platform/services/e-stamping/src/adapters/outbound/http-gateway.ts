import type {
  EStampGateway,
  GatewayAcquireRequest,
  GatewayAcquireResult,
  GatewayStatusResult,
} from '../../ports/outbound/repositories';

export interface HttpEStampGatewayConfig {
  apiBaseUrl: string;
  clientId: string;
  clientSecret: string;
  scope?: string;
  /** Injectable for tests; defaults to global fetch. */
  fetchImpl?: typeof fetch;
  /** Injectable clock for token-expiry math (tests); defaults to Date.now. */
  nowMs?: () => number;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
}

interface ProviderCertificate {
  stamp_certificate_number: string;
  issued_at: string;
  issued_by: string;
  valid_until: string;
  certificate_pem?: string;
}

interface ProviderReceipt {
  receipt_id: string;
  pdf_url?: string;
  receipt_hash?: string;
}

interface AcquireResponse {
  stamp_id: string;
  status?: string;
  payment_url?: string;
  /** Some providers settle synchronously — capture the certificate when they do. */
  certificate?: ProviderCertificate;
  receipt?: ProviderReceipt;
}

interface StatusResponse {
  status: string;
  reason?: string;
  certificate?: ProviderCertificate;
  receipt?: ProviderReceipt;
}

function mapCertificate(c: ProviderCertificate | undefined) {
  return c
    ? {
        certificateNumber: c.stamp_certificate_number,
        issuedBy: c.issued_by,
        issuedAt: c.issued_at,
        validUntil: c.valid_until,
        certificatePem: c.certificate_pem,
      }
    : undefined;
}

function mapReceipt(r: ProviderReceipt | undefined) {
  return r
    ? { receiptId: r.receipt_id, receiptUrl: r.pdf_url, receiptHash: r.receipt_hash }
    : undefined;
}

/** Provider statuses → domain statuses. Unknown statuses stay pending (safe to re-poll). */
function toStatus(providerStatus: string | undefined): 'pending' | 'acquired' | 'failed' {
  const s = (providerStatus ?? 'PENDING').toUpperCase();
  if (s === 'ACQUIRED') return 'acquired';
  if (s === 'FAILED') return 'failed';
  return 'pending';
}

/**
 * Real e-stamp provider client per the reference architecture §3.2: OAuth 2.0 client-credentials
 * (token cached with a 5-minute expiry buffer), `POST /v2/stamps/acquire`, and
 * `GET /v2/stamps/{id}/status`. Built on injectable fetch so the token/polling logic is unit-
 * testable without a live provider. Live only when ESTAMP_* env is configured (platform wiring).
 */
export class HttpEStampGateway implements EStampGateway {
  readonly simulated = false;

  private accessToken: string | null = null;
  private tokenExpiryMs = 0;
  private readonly fetchImpl: typeof fetch;
  private readonly nowMs: () => number;

  constructor(private readonly config: HttpEStampGatewayConfig) {
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.nowMs = config.nowMs ?? Date.now;
  }

  private url(path: string): string {
    return `${this.config.apiBaseUrl.replace(/\/$/, '')}${path}`;
  }

  /** OAuth client-credentials token, cached until 5 minutes before expiry. */
  private async ensureToken(): Promise<string> {
    const now = this.nowMs();
    if (this.accessToken && this.tokenExpiryMs > now + 300_000) return this.accessToken;

    const response = await this.fetchImpl(this.url('/oauth/token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        scope: this.config.scope ?? 'stamp:acquire',
      }).toString(),
    });
    if (!response.ok) {
      throw new Error(`e-stamp authentication failed (${response.status})`);
    }
    const token = (await response.json()) as TokenResponse;
    this.accessToken = token.access_token;
    this.tokenExpiryMs = now + token.expires_in * 1000;
    return this.accessToken;
  }

  async acquire(request: GatewayAcquireRequest): Promise<GatewayAcquireResult> {
    const token = await this.ensureToken();
    const response = await this.fetchImpl(this.url('/v2/stamps/acquire'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        request_id: crypto.randomUUID(),
        document_type: request.documentType,
        stamp_value: request.stampValue,
        currency: 'INR',
        payable_state: request.payableState,
        payee_reference: request.payeeReference,
        metadata: { parties: request.parties, subject: request.subject },
      }),
    });
    if (!response.ok) {
      throw new Error(`e-stamp acquisition failed (${response.status})`);
    }
    const body = (await response.json()) as AcquireResponse;
    return {
      gatewayStampId: body.stamp_id,
      status: toStatus(body.status),
      paymentUrl: body.payment_url,
      // Synchronously-settling providers return the certificate here; without mapping it the
      // record would be acquired-but-certificate-less forever (refresh no-ops on non-pending).
      certificate: mapCertificate(body.certificate),
      receipt: mapReceipt(body.receipt),
    };
  }

  async getStatus(gatewayStampId: string): Promise<GatewayStatusResult> {
    const token = await this.ensureToken();
    const response = await this.fetchImpl(
      this.url(`/v2/stamps/${encodeURIComponent(gatewayStampId)}/status`),
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!response.ok) {
      throw new Error(`e-stamp status check failed (${response.status})`);
    }
    const body = (await response.json()) as StatusResponse;
    const status = toStatus(body.status);
    return {
      status,
      failureReason: status === 'failed' ? (body.reason ?? 'acquisition failed') : undefined,
      certificate: mapCertificate(body.certificate),
      receipt: mapReceipt(body.receipt),
    };
  }
}
