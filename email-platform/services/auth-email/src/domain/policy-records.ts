/**
 * Domain logic for DMARC aggregate (rua) reporting, MTA-STS enforcement, TLS-RPT, and BIMI.
 * Covers Doc-1 SYS-AUTH-004 (rua monitored mailbox + review), SYS-AUTH-005 (MTA-STS enforce after a
 * ≥2-week test period; TLS-RPT), SYS-AUTH-006 (BIMI once DMARC is at enforcement).
 */

import type { DmarcPolicy } from './dmarc';

// ---------------------------------------------------------------------------
// SYS-AUTH-004 — DMARC aggregate (rua) reports
// ---------------------------------------------------------------------------

/** Extract the rua reporting mailboxes from a raw DMARC TXT record. */
export function extractRuaMailboxes(dmarcTxt: string): string[] {
  const m = dmarcTxt.match(/rua=([^;]+)/i);
  if (!m || !m[1]) return [];
  return m[1]
    .split(',')
    .map((u) => u.trim().replace(/^mailto:/i, ''))
    .filter(Boolean);
}

export interface AggregateRecordRow {
  sourceIp: string;
  count: number;
  dkim: 'pass' | 'fail';
  spf: 'pass' | 'fail';
}

export interface AggregateReport {
  orgName: string;
  domain: string;
  dateRange: { begin: number; end: number };
  records: AggregateRecordRow[];
}

export interface AggregateSummary {
  total: number;
  passing: number;
  failing: number;
  passRate: number;
  /** Sources sending mail that fails DMARC alignment — candidates for investigation. */
  failingSources: { sourceIp: string; count: number }[];
}

/** Summarise an ingested rua report so a monitored mailbox/owner can review it (SYS-AUTH-004). */
export function summarizeAggregateReport(report: AggregateReport): AggregateSummary {
  let passing = 0;
  let failing = 0;
  const failingBySource = new Map<string, number>();
  for (const r of report.records) {
    const passes = r.dkim === 'pass' || r.spf === 'pass';
    if (passes) passing += r.count;
    else {
      failing += r.count;
      failingBySource.set(r.sourceIp, (failingBySource.get(r.sourceIp) ?? 0) + r.count);
    }
  }
  const total = passing + failing;
  return {
    total,
    passing,
    failing,
    passRate: total === 0 ? 1 : passing / total,
    failingSources: [...failingBySource.entries()]
      .map(([sourceIp, count]) => ({ sourceIp, count }))
      .sort((a, b) => b.count - a.count),
  };
}

// ---------------------------------------------------------------------------
// SYS-AUTH-005 — MTA-STS + TLS-RPT
// ---------------------------------------------------------------------------

export type MtaStsMode = 'none' | 'testing' | 'enforce';
const TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;

/** Enforce is only allowed after a ≥2-week testing period (SYS-AUTH-005). */
export function canEnforceMtaSts(testingSince: number, now: number): boolean {
  return now - testingSince >= TWO_WEEKS_MS;
}

export function buildMtaStsPolicy(input: {
  mode: MtaStsMode;
  mx: string[];
  maxAgeSeconds?: number;
}): string {
  const maxAge = input.maxAgeSeconds ?? 604800;
  const lines = ['version: STSv1', `mode: ${input.mode}`];
  for (const mx of input.mx) lines.push(`mx: ${mx}`);
  lines.push(`max_age: ${maxAge}`);
  return lines.join('\n') + '\n';
}

/** TLS-RPT DNS record value (SYS-AUTH-005). */
export function buildTlsRptRecord(rua: string[]): string {
  return `v=TLSRPTv1; rua=${rua.map((u) => (u.startsWith('mailto:') ? u : `mailto:${u}`)).join(',')}`;
}

// ---------------------------------------------------------------------------
// SYS-AUTH-006 — BIMI
// ---------------------------------------------------------------------------

/** BIMI may only be published once DMARC is at enforcement (quarantine/reject) at full coverage. */
export function canPublishBimi(policy: DmarcPolicy, pct: number): boolean {
  return (policy === 'quarantine' || policy === 'reject') && pct === 100;
}

export function buildBimiRecord(input: { logoUrl: string; vmcUrl?: string }): string {
  if (!input.logoUrl.endsWith('.svg')) {
    throw new Error('BIMI logo must be an SVG (SVG Tiny PS).');
  }
  const parts = ['v=BIMI1', `l=${input.logoUrl}`];
  if (input.vmcUrl) parts.push(`a=${input.vmcUrl}`);
  return parts.join('; ');
}
