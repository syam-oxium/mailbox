import { simpleParser, type ParsedMail } from 'mailparser';
import type { AuthVerifier, AuthResult } from '@email-platform/auth-email';
import type { AuthResults } from '../../domain/pipeline';
import type { Authenticate, AuthContext } from './smtp-ingest';

/**
 * Bridges the auth-email {@link AuthVerifier} (real SPF/DKIM/DMARC over live DNS) into the SMTP
 * ingest daemon's {@link Authenticate} hook — replacing the v1 stance that stamped every message
 * authenticated (which disabled the pipeline's spoof gating entirely).
 *
 * Cross-service note: this imports @email-platform/auth-email via its PUBLIC barrel only — the same
 * composition pattern the huddle-sfu daemon uses for @email-platform/huddle (allowed by
 * no-cross-service-internals; see .dependency-cruiser.cjs).
 *
 * Failure posture: any verifier error, missing input, or timeout degrades to ALL-`none` — i.e.
 * "unauthenticated", which the pipeline turns into a delivered-with-banner message. Infrastructure
 * trouble must never invent a `pass` (spoof slips through) or a `fail` (legit mail quarantined).
 */

/** The conservative fallback: unauthenticated, never fabricated. */
export const UNVERIFIED: AuthResults = { spf: 'none', dkim: 'none', dmarc: 'none', arc: 'none' };

/** Default wall-clock budget for the live DNS round-trips behind one verification. */
export const DEFAULT_VERIFY_TIMEOUT_MS = 5_000;

/**
 * Map the verifier's verdict (contracts `AuthVerdict`) onto the pipeline's narrower
 * {@link AuthResults}. `neutral`/`temperror`/`permerror` all collapse to `none`: neutral IS
 * no-assertion by definition, temperror is infrastructure noise, and permerror (broken published
 * record) must not spam-flag a sender for a syntax mistake. ARC is not evaluated (no chain
 * validation yet) so it is always `none`.
 */
export function verdictToAuthResults(
  verdict: AuthResult['verdict'],
  dmarcDisposition?: AuthResult['disposition'],
): AuthResults {
  const spf =
    verdict.spf === 'pass' || verdict.spf === 'fail' || verdict.spf === 'softfail'
      ? verdict.spf
      : 'none';
  return {
    spf,
    dkim: verdict.dkim,
    dmarc: verdict.dmarc,
    arc: 'none',
    // Carry the policy through: the pipeline needs it to avoid quarantining mail from domains that
    // published `p=none`. Without it the only safe reading of a failure is "withhold".
    ...(dmarcDisposition ? { dmarcDisposition } : {}),
  };
}

/** Strip an IPv6-mapped IPv4 prefix (`::ffff:1.2.3.4` → `1.2.3.4`) — how smtp-server reports v4 peers. */
export function normalizeSenderIp(remoteAddress: string | undefined): string {
  const ip = (remoteAddress ?? '').trim();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  return mapped ? mapped[1]! : ip;
}

const domainOf = (address: string | undefined): string =>
  address?.split('@')[1]?.trim().toLowerCase() ?? '';

/**
 * Raw header values by lower-cased name, from mailparser's `headerLines` (the un-decoded wire
 * form — DKIM's `b=`/`bh=` values must reach the verifier byte-intact, and mailparser's decoded
 * `headers` map restructures exactly the values DKIM signs).
 */
function rawHeaderRecord(parsed: ParsedMail): Record<string, string> {
  const record: Record<string, string> = {};
  for (const { key, line } of parsed.headerLines) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    // First occurrence wins — DKIM signs the last-added (first-transmitted) instance of a header,
    // and for our simplified verifier one value per name is the contract.
    if (!(key in record)) record[key] = line.slice(idx + 1).trim();
  }
  return record;
}

export interface VerifierAuthenticateOptions {
  /** Budget for one verification's DNS round-trips; elapsed ⇒ {@link UNVERIFIED}. */
  timeoutMs?: number;
  /** Observability hook — called when verification degrades to {@link UNVERIFIED}. */
  onDegraded?: (reason: string) => void;
}

/**
 * Build an {@link Authenticate} hook backed by a real {@link AuthVerifier}. Uses the ingest
 * adapter's already-parsed message when provided (third argument) and parses the raw bytes itself
 * otherwise, so it works both in-process and standalone.
 */
export function createVerifierAuthenticate(
  verifier: Pick<AuthVerifier, 'verify'>,
  opts: VerifierAuthenticateOptions = {},
): Authenticate {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_VERIFY_TIMEOUT_MS;
  return async (raw: Buffer, ctx: AuthContext, parsed?: ParsedMail): Promise<AuthResults> => {
    try {
      const mail = parsed ?? (await simpleParser(raw));
      const fromDomain = domainOf(mail.from?.value[0]?.address);
      if (!fromDomain) {
        opts.onDegraded?.('no-from-domain');
        return UNVERIFIED;
      }
      const headers = rawHeaderRecord(mail);
      const result = await withTimeout(
        verifier.verify({
          senderIp: normalizeSenderIp(ctx.remoteAddress),
          // RFC 7208: SPF evaluates the MAIL FROM domain; fall back to From for callers with no
          // envelope (e.g. ingestRaw exercised without an SMTP session).
          mailFromDomain: domainOf(ctx.mailFrom) || fromDomain,
          fromDomain,
          headers,
          body: typeof mail.text === 'string' ? mail.text : '',
          ...(headers['dkim-signature'] ? { dkimSignature: headers['dkim-signature'] } : {}),
        }),
        timeoutMs,
      );
      return verdictToAuthResults(result.verdict, result.disposition);
    } catch (err) {
      opts.onDegraded?.(err instanceof Error ? err.message : 'verify-failed');
      return UNVERIFIED;
    }
  };
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`auth verification timed out after ${ms}ms`)),
      ms,
    );
    timer.unref?.();
    work.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}
