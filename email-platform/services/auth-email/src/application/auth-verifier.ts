import type { AuthVerdict } from '@email-platform/contracts';
import { evaluateSpf, type TxtLookup } from '../domain/spf';
import { verifyDkim } from '../domain/dkim';
import { parseDmarc, evaluateDmarc, type Disposition } from '../domain/dmarc';
import type { DnsPort } from '../ports/outbound/dns';

export interface InboundForAuth {
  senderIp: string;
  mailFromDomain: string;
  fromDomain: string;
  headers: Record<string, string>;
  body: string;
  /** Value of the DKIM-Signature header, if present. */
  dkimSignature?: string;
}

export interface AuthResult {
  verdict: AuthVerdict;
  disposition: Disposition;
}

/** Orchestrates SPF + DKIM + DMARC for an inbound message (Doc-1 CAP-AUTH). */
export class AuthVerifier {
  constructor(private readonly dns: DnsPort) {}

  async verify(msg: InboundForAuth): Promise<AuthResult> {
    // SPF: build a synchronous lookup by pre-fetching the chain lazily via a cache.
    const txtCache = new Map<string, string[] | undefined>();
    const prefetch = async (domain: string, depth = 0): Promise<void> => {
      if (depth > 10 || txtCache.has(domain)) return;
      const txts = await this.dns.txt(domain);
      txtCache.set(domain, txts);
      const spf = txts?.find((t) => t.toLowerCase().startsWith('v=spf1'));
      if (!spf) return;
      for (const term of spf.split(/\s+/)) {
        if (term.startsWith('include:')) await prefetch(term.slice(8), depth + 1);
        // `redirect=` targets must be prefetched too, or the synchronous evaluator finds no record
        // for them and returns permerror. gmail.com is nothing BUT a redirect, so missing this
        // makes redirect support in evaluateSpf inert — the lookup would never have the target.
        else if (term.toLowerCase().startsWith('redirect=')) {
          await prefetch(term.slice('redirect='.length), depth + 1);
        }
      }
    };
    await prefetch(msg.mailFromDomain);
    const lookup: TxtLookup = (d) => txtCache.get(d);
    const spf = evaluateSpf(msg.mailFromDomain, msg.senderIp, lookup);

    // DKIM
    const dkimTags = msg.dkimSignature
      ? Object.fromEntries(
          msg.dkimSignature.split(';').map((p) => {
            const i = p.indexOf('=');
            return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
          }),
        )
      : {};
    const selector = dkimTags.s;
    const dkimDomainTag = dkimTags.d;
    let dnsPublicKey: string | undefined;
    if (selector && dkimDomainTag) {
      const rec = await this.dns.txt(`${selector}._domainkey.${dkimDomainTag}`);
      const pub = rec?.find((t) => t.includes('p='));
      dnsPublicKey = pub
        ? (pub
            .split(';')
            .find((t) => t.trim().startsWith('p='))
            ?.split('p=')[1]
            ?.trim() ?? undefined)
        : undefined;
    }
    const dkim = verifyDkim(msg.dkimSignature, msg.headers, msg.body, dnsPublicKey);

    // DMARC
    const record = parseDmarc(await this.dns.txt(`_dmarc.${msg.fromDomain}`));
    const dmarc = evaluateDmarc({
      fromDomain: msg.fromDomain,
      record,
      spf,
      spfDomain: msg.mailFromDomain,
      dkim: dkim.result,
      dkimDomain: dkim.domain,
    });

    return {
      verdict: {
        spf,
        dkim: dkim.result,
        dmarc: dmarc.result,
        aligned: dmarc.dkimAligned || dmarc.spfAligned,
      },
      disposition: dmarc.disposition,
    };
  }
}
