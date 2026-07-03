/**
 * SYS-CMP-006 — Compliance footer rule (appended where legally required).
 */

export interface FooterRule {
  enabled: boolean;
  text: string;
  /** Only append when the recipient domain is external to the org. */
  externalOnly?: boolean;
}

export function shouldAppendFooter(rule: FooterRule, isExternal: boolean): boolean {
  if (!rule.enabled) return false;
  if (rule.externalOnly && !isExternal) return false;
  return true;
}

export function applyFooter(body: string, rule: FooterRule, isExternal: boolean): string {
  if (!shouldAppendFooter(rule, isExternal)) return body;
  if (body.includes(rule.text)) return body;
  return `${body}\n\n-- \n${rule.text}`;
}
