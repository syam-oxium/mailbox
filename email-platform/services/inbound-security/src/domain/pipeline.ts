/**
 * SYS-INB-001/002/003/007 — Inbound filter-stage pipeline.
 *
 * A deterministic, ordered set of stages each contributing a disposition and a
 * reason. The pipeline result is the most severe disposition produced, with the
 * full per-stage trace retained for logging/searchability (SYS-INB-006).
 */
import { escalate, type Disposition } from './disposition';

export interface AuthResults {
  spf: 'pass' | 'fail' | 'softfail' | 'none';
  dkim: 'pass' | 'fail' | 'none';
  dmarc: 'pass' | 'fail' | 'none';
  arc: 'pass' | 'fail' | 'none';
  /**
   * What the From-domain's OWN published DMARC policy asks us to do with a failure (`p=`), as
   * evaluated by auth-email. Absent when no verdict was available. A domain publishing `p=none` is
   * explicitly asking for monitoring only, and overriding that withholds legitimate mail — which is
   * exactly what happened in production to every Gmail message.
   */
  dmarcDisposition?: 'deliver' | 'quarantine' | 'reject';
}

export interface InboundMessage {
  id: string;
  from: string;
  to: string[];
  subject: string;
  body: string;
  auth: AuthResults;
  attachments: { filename: string; sha256: string; sizeBytes: number }[];
}

export interface ContentComplianceRule {
  id: string;
  /** Case-insensitive phrase match against subject+body. */
  phrase: string;
  disposition: Disposition;
}

export interface PipelineConfig {
  /** SYS-INB-002: spam engine on; allowlists deliberately minimized. */
  spamThreshold: number;
  /** SYS-INB-003: attachment sandbox enabled. */
  sandboxEnabled: boolean;
  /** Hashes flagged by the sandbox/AV feed as malicious. */
  maliciousHashes: string[];
  /** Extensions always treated as dangerous executables. */
  dangerousExtensions: string[];
  /** SYS-INB-007: business-specific content-compliance rules. */
  contentRules: ContentComplianceRule[];
}

export const DEFAULT_PIPELINE_CONFIG: PipelineConfig = {
  spamThreshold: 5,
  sandboxEnabled: true,
  maliciousHashes: [],
  dangerousExtensions: ['exe', 'scr', 'js', 'vbs', 'bat', 'cmd', 'jar'],
  contentRules: [],
};

export interface StageOutcome {
  stage: string;
  disposition: Disposition;
  reason: string;
}

export interface PipelineResult {
  disposition: Disposition;
  spamScore: number;
  stages: StageOutcome[];
}

const SPAM_TERMS = ['viagra', 'lottery', 'wire transfer', 'bitcoin', 'prince', 'act now'];

function ext(filename: string): string {
  const i = filename.lastIndexOf('.');
  return i === -1 ? '' : filename.slice(i + 1).toLowerCase();
}

/** SYS-INB-001: authentication / anti-spoofing stage. */
function authStage(msg: InboundMessage): StageOutcome {
  const { dmarc, spf, dkim } = msg.auth;
  if (dmarc === 'fail') {
    // Honour the sender domain's published policy rather than always quarantining. `p=none` means
    // "report, take no action"; treating it as quarantine withholds mail the owner never asked us
    // to withhold. Unknown policy stays conservative (quarantine).
    //
    // `p=reject` is enforced as QUARANTINE, not the pipeline's `reject`: a reject is dropped with
    // no durable record at all, whereas quarantine is retained, auditable and releasable. The mail
    // is withheld either way; this keeps a mistake recoverable.
    const policy = msg.auth.dmarcDisposition ?? 'quarantine';
    if (policy === 'deliver') {
      return { stage: 'authentication', disposition: 'banner', reason: 'dmarc-fail-policy-none' };
    }
    return { stage: 'authentication', disposition: 'quarantine', reason: 'dmarc-fail' };
  }
  if (spf === 'fail' && dkim !== 'pass') {
    return { stage: 'authentication', disposition: 'spam', reason: 'spf-fail-no-dkim' };
  }
  if (dmarc === 'none' || spf === 'none') {
    return { stage: 'authentication', disposition: 'banner', reason: 'unauthenticated-sender' };
  }
  return { stage: 'authentication', disposition: 'deliver', reason: 'authenticated' };
}

/** SYS-INB-002: spam/phishing scoring stage. */
function spamStage(msg: InboundMessage, cfg: PipelineConfig): StageOutcome {
  const hay = `${msg.subject} ${msg.body}`.toLowerCase();
  let score = 0;
  for (const term of SPAM_TERMS) if (hay.includes(term)) score += 3;
  if (/https?:\/\/\d+\.\d+\.\d+\.\d+/.test(hay)) score += 4; // raw-IP link
  if (msg.auth.dkim === 'fail') score += 2;
  const disposition: Disposition = score >= cfg.spamThreshold ? 'spam' : 'deliver';
  return { stage: 'spam-scan', disposition, reason: `score=${score}` };
}

/** SYS-INB-003: attachment sandbox / malware stage. */
function sandboxStage(msg: InboundMessage, cfg: PipelineConfig): StageOutcome {
  if (!cfg.sandboxEnabled) {
    return { stage: 'sandbox', disposition: 'deliver', reason: 'sandbox-disabled' };
  }
  for (const att of msg.attachments) {
    if (cfg.maliciousHashes.includes(att.sha256)) {
      return { stage: 'sandbox', disposition: 'reject', reason: `malware:${att.filename}` };
    }
    if (cfg.dangerousExtensions.includes(ext(att.filename))) {
      return {
        stage: 'sandbox',
        disposition: 'quarantine',
        reason: `dangerous-ext:${att.filename}`,
      };
    }
  }
  return { stage: 'sandbox', disposition: 'deliver', reason: 'clean' };
}

/** SYS-INB-007: content-compliance stage. */
function contentStage(msg: InboundMessage, cfg: PipelineConfig): StageOutcome {
  const hay = `${msg.subject} ${msg.body}`.toLowerCase();
  for (const rule of cfg.contentRules) {
    if (hay.includes(rule.phrase.toLowerCase())) {
      return {
        stage: 'content-compliance',
        disposition: rule.disposition,
        reason: `rule:${rule.id}`,
      };
    }
  }
  return { stage: 'content-compliance', disposition: 'deliver', reason: 'no-match' };
}

export function runPipeline(msg: InboundMessage, cfg: PipelineConfig): PipelineResult {
  const stages = [
    authStage(msg),
    spamStage(msg, cfg),
    sandboxStage(msg, cfg),
    contentStage(msg, cfg),
  ];
  let disposition: Disposition = 'deliver';
  for (const s of stages) disposition = escalate(disposition, s.disposition);
  const spamScore = Number(stages[1]?.reason.split('=')[1] ?? 0);
  return { disposition, spamScore, stages };
}
