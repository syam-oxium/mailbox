import type { SpfResult } from './spf';
import type { DkimResult } from './dkim';

/** DMARC evaluation + alignment (Doc-1 SYS-AUTH-003). */
export type DmarcPolicy = 'none' | 'quarantine' | 'reject';
export type DmarcResult = 'pass' | 'fail' | 'none';
export type Disposition = 'deliver' | 'quarantine' | 'reject';

export interface DmarcRecord {
  policy: DmarcPolicy;
  /** Subdomain policy; falls back to `policy`. */
  subPolicy?: DmarcPolicy;
  /** Alignment mode for DKIM/SPF: 'r' relaxed (org-domain match) or 's' strict (exact). */
  adkim: 'r' | 's';
  aspf: 'r' | 's';
  /** Percentage of failing mail to which the policy is applied. */
  pct: number;
}

export function parseDmarc(txts: string[] | undefined): DmarcRecord | null {
  const rec = txts?.find((t) => t.toLowerCase().startsWith('v=dmarc1'));
  if (!rec) return null;
  const tags: Record<string, string> = {};
  for (const part of rec.split(';')) {
    const [k, v] = part.split('=').map((s) => s?.trim().toLowerCase());
    if (k && v) tags[k] = v;
  }
  const policy = (tags.p as DmarcPolicy) ?? 'none';
  return {
    policy: ['none', 'quarantine', 'reject'].includes(policy) ? policy : 'none',
    subPolicy: tags.sp as DmarcPolicy | undefined,
    adkim: tags.adkim === 's' ? 's' : 'r',
    aspf: tags.aspf === 's' ? 's' : 'r',
    pct: tags.pct ? Math.max(0, Math.min(100, Number(tags.pct))) : 100,
  };
}

/** Organizational domain: naive eTLD+1 (last two labels). Sufficient for relaxed alignment here. */
export function orgDomain(domain: string): string {
  const labels = domain.toLowerCase().split('.').filter(Boolean);
  return labels.slice(-2).join('.');
}

function aligned(a: string, b: string, mode: 'r' | 's'): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return mode === 's' ? x === y : orgDomain(x) === orgDomain(y);
}

export interface DmarcInput {
  fromDomain: string;
  record: DmarcRecord | null;
  spf: SpfResult;
  spfDomain: string; // MAIL FROM (envelope) domain
  dkim: DkimResult;
  dkimDomain?: string;
}

export interface DmarcEvaluation {
  result: DmarcResult;
  disposition: Disposition;
  dkimAligned: boolean;
  spfAligned: boolean;
}

export function evaluateDmarc(input: DmarcInput): DmarcEvaluation {
  if (!input.record) {
    return { result: 'none', disposition: 'deliver', dkimAligned: false, spfAligned: false };
  }
  const dkimAligned =
    input.dkim === 'pass' &&
    !!input.dkimDomain &&
    aligned(input.dkimDomain, input.fromDomain, input.record.adkim);
  const spfAligned =
    input.spf === 'pass' && aligned(input.spfDomain, input.fromDomain, input.record.aspf);

  const pass = dkimAligned || spfAligned;
  if (pass) return { result: 'pass', disposition: 'deliver', dkimAligned, spfAligned };

  const policy = input.record.policy;
  const disposition: Disposition =
    policy === 'reject' ? 'reject' : policy === 'quarantine' ? 'quarantine' : 'deliver';
  return { result: 'fail', disposition, dkimAligned, spfAligned };
}
