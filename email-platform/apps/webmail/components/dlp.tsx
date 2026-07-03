'use client';

export interface DlpFinding {
  kind: 'credit-card' | 'ssn' | 'secret';
  label: string;
}

/**
 * Surfaces DLP/sensitivity conditions from CAP-SEC in the composer
 * (Doc-2 UI-COMP-003, UI-PRIN-009, UI-RISK-09). Pure scanner so it is deterministically testable;
 * the authoritative DLP decision still happens server-side in CAP-SEC.
 */
export function scanForSensitive(text: string): DlpFinding[] {
  const findings: DlpFinding[] = [];
  // 13–16 digits, optionally separated by single spaces or dashes (payment-card shape).
  if (/\d(?:[ -]?\d){12,15}/.test(text)) {
    findings.push({ kind: 'credit-card', label: 'Looks like a payment card number' });
  }
  if (/\b\d{3}-\d{2}-\d{4}\b/.test(text)) {
    findings.push({ kind: 'ssn', label: 'Looks like a national ID / SSN' });
  }
  if (/\b(password|api[_-]?key|secret|token)\b\s*[:=]/i.test(text)) {
    findings.push({ kind: 'secret', label: 'Looks like a credential or secret' });
  }
  return findings;
}

/** Inline, actionable DLP warning (not a silent failure). */
export function DlpNotice({ findings }: { findings: DlpFinding[] }) {
  if (findings.length === 0) return null;
  return (
    <div role="alert" className="rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
      <p className="font-semibold">Sensitive content detected</p>
      <ul className="ml-4 list-disc">
        {findings.map((f) => (
          <li key={f.kind}>{f.label}. Remove it or apply confidential mode before sending.</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Honest confidential-mode messaging (Doc-2 UI-RISK-09 / Doc-1 RISK-09): plain-language about what
 * the protection does and does not do — the user is never misled that it is real end-to-end security.
 */
export function ConfidentialBanner() {
  return (
    <div className="rounded-lg border border-border bg-muted p-3 text-sm">
      <p className="font-semibold">Confidential mode is on</p>
      <p className="text-muted-foreground">
        Recipients can’t forward, copy, or download this message in our client, and it can expire.
        This is a deterrent, not encryption — recipients can still screenshot or photograph it, and
        external mail systems may not honour these limits.
      </p>
    </div>
  );
}
