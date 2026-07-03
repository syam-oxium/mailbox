/**
 * Built-in anti-BEC (Business Email Compromise) engine (Doc-1 SYS-INB-008).
 *
 * We rely on our built-in engine rather than a specialist third-party processor; this module *is*
 * that engine plus the recorded decision/rationale. It flags display-name spoofing of known
 * executives, look-alike (cousin) domains, reply-to mismatch, and urgent financial-action language.
 */

export interface BecSignals {
  fromDisplayName: string;
  fromDomain: string;
  replyToDomain?: string;
  subject: string;
  body: string;
  /** Known internal executives and the legitimate domain, for impersonation checks. */
  knownExecutives: string[];
  ownDomain: string;
}

export interface BecVerdict {
  score: number; // 0–1
  risk: 'low' | 'medium' | 'high';
  reasons: string[];
}

function levenshtein(a: string, b: string): number {
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i, ...Array<number>(n).fill(0)];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min((curr[j - 1] ?? 0) + 1, (prev[j] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    prev = curr;
  }
  return prev[n] ?? 0;
}

/** True when `domain` is a near-miss of our own domain (cousin/look-alike) but not equal. */
export function isLookalikeDomain(domain: string, ownDomain: string): boolean {
  const d = domain.toLowerCase();
  const own = ownDomain.toLowerCase();
  if (d === own) return false;
  const distance = levenshtein(d, own);
  return distance > 0 && distance <= 2;
}

const URGENT_FINANCIAL =
  /\b(wire transfer|urgent payment|update bank|gift card|invoice attached|change.*account|pay immediately)\b/i;

export function evaluateBec(signals: BecSignals): BecVerdict {
  const reasons: string[] = [];
  let score = 0;

  const impersonatesExec = signals.knownExecutives.some(
    (e) => e.toLowerCase() === signals.fromDisplayName.trim().toLowerCase(),
  );
  const fromIsExternal = signals.fromDomain.toLowerCase() !== signals.ownDomain.toLowerCase();
  if (impersonatesExec && fromIsExternal) {
    score += 0.5;
    reasons.push('Display name matches an executive but sender is external.');
  }

  if (isLookalikeDomain(signals.fromDomain, signals.ownDomain)) {
    score += 0.3;
    reasons.push('Sender domain is a look-alike of the corporate domain.');
  }

  if (
    signals.replyToDomain &&
    signals.replyToDomain.toLowerCase() !== signals.fromDomain.toLowerCase()
  ) {
    score += 0.2;
    reasons.push('Reply-To domain differs from From domain.');
  }

  if (URGENT_FINANCIAL.test(signals.subject) || URGENT_FINANCIAL.test(signals.body)) {
    score += 0.3;
    reasons.push('Urgent financial-action language detected.');
  }

  score = Math.min(1, score);
  const risk = score >= 0.7 ? 'high' : score >= 0.4 ? 'medium' : 'low';
  return { score, risk, reasons };
}

/** SYS-INB-008 decision record: we use the built-in engine; rationale is explicit and auditable. */
export const BEC_ENGINE_DECISION = {
  engine: 'built-in',
  specialistProcessor: null,
  rationale:
    'Built-in heuristic anti-BEC engine covers display-name spoofing, look-alike domains, ' +
    'reply-to mismatch, and urgent-financial language without sharing message content with a ' +
    'third-party processor. Revisit if false-negative rate exceeds target.',
} as const;
