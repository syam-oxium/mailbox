/**
 * SYS-CON-003 — Compose autocomplete drawing from personal contacts, the GAL,
 * and recent recipients, ranked by relevance.
 */
import { displayName, primaryEmail, type Contact } from './contact';

export interface Suggestion {
  email: string;
  name: string;
  source: 'recent' | 'personal' | 'gal';
  score: number;
}

export interface AutocompleteInputs {
  query: string;
  personal: Contact[];
  gal: Contact[];
  /** Recently used recipient addresses, most-recent first. */
  recent: string[];
}

const SOURCE_WEIGHT = { recent: 100, personal: 50, gal: 25 } as const;

export function autocomplete(inputs: AutocompleteInputs, limit = 10): Suggestion[] {
  const q = inputs.query.trim().toLowerCase();
  const byEmail = new Map<string, Suggestion>();

  const consider = (
    email: string,
    name: string,
    source: Suggestion['source'],
    rankBonus: number,
  ) => {
    if (!email) return;
    const hay = `${name} ${email}`.toLowerCase();
    if (q && !hay.includes(q)) return;
    const starts = email.toLowerCase().startsWith(q) || name.toLowerCase().startsWith(q) ? 20 : 0;
    const score = SOURCE_WEIGHT[source] + rankBonus + starts;
    const existing = byEmail.get(email.toLowerCase());
    if (!existing || existing.score < score) {
      byEmail.set(email.toLowerCase(), { email, name, source, score });
    }
  };

  inputs.recent.forEach((email, i) => consider(email, email, 'recent', Math.max(0, 20 - i)));
  for (const c of inputs.personal) consider(primaryEmail(c) ?? '', displayName(c), 'personal', 0);
  for (const c of inputs.gal) consider(primaryEmail(c) ?? '', displayName(c), 'gal', 0);

  return [...byEmail.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}
