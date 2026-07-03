/**
 * SYS-SEC-004 — Data Loss Prevention (DLP).
 *
 * Content scanning for sensitive data classes with graduated enforcement
 * actions (warn / quarantine / block), verified per rule.
 */

export type DlpAction = 'allow' | 'warn' | 'quarantine' | 'block';

export type DataClass = 'credit_card' | 'ssn' | 'iban' | 'secret_keyword';

const SEVERITY: Record<DlpAction, number> = {
  allow: 0,
  warn: 1,
  quarantine: 2,
  block: 3,
};

export function moreSevere(a: DlpAction, b: DlpAction): DlpAction {
  return SEVERITY[a] >= SEVERITY[b] ? a : b;
}

export interface DlpRule {
  id: string;
  name: string;
  dataClass: DataClass;
  action: DlpAction;
  /** For `secret_keyword`: case-insensitive phrases that trip the rule. */
  keywords?: string[];
}

export interface DlpMatch {
  ruleId: string;
  dataClass: DataClass;
  action: DlpAction;
  /** Redacted excerpt (never the full secret). */
  sample: string;
}

export interface DlpResult {
  action: DlpAction;
  matches: DlpMatch[];
}

/** Luhn check digit validation for candidate card numbers. */
function luhnValid(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = digits.charCodeAt(i) - 48;
    if (n < 0 || n > 9) return false;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function redact(value: string): string {
  const last = value.slice(-4);
  return `${'•'.repeat(Math.max(0, value.length - 4))}${last}`;
}

const CARD_RE = /\b(?:\d[ -]?){13,19}\b/g;
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/g;
const IBAN_RE = /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/g;

function detect(dataClass: DataClass, content: string, rule: DlpRule): string[] {
  switch (dataClass) {
    case 'credit_card': {
      const hits: string[] = [];
      for (const m of content.match(CARD_RE) ?? []) {
        const digits = m.replace(/[ -]/g, '');
        if (digits.length >= 13 && digits.length <= 19 && luhnValid(digits)) hits.push(digits);
      }
      return hits;
    }
    case 'ssn':
      return content.match(SSN_RE) ?? [];
    case 'iban':
      return content.match(IBAN_RE) ?? [];
    case 'secret_keyword': {
      const lc = content.toLowerCase();
      return (rule.keywords ?? []).filter((k) => lc.includes(k.toLowerCase()));
    }
    default:
      return [];
  }
}

/** Scan content against active DLP rules; resulting action is the most severe match. */
export function scanDlp(content: string, rules: DlpRule[]): DlpResult {
  const matches: DlpMatch[] = [];
  let action: DlpAction = 'allow';

  for (const rule of rules) {
    for (const hit of detect(rule.dataClass, content, rule)) {
      matches.push({
        ruleId: rule.id,
        dataClass: rule.dataClass,
        action: rule.action,
        sample: redact(hit),
      });
      action = moreSevere(action, rule.action);
    }
  }

  return { action, matches };
}
