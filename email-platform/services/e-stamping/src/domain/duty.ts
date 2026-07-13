/**
 * SYS-EST-002 — Stamp-duty calculation (Indian Stamp Act). Duty depends on the instrument type,
 * the transaction value, and the state. Slab tables mirror the reference architecture (Kerala
 * contracts example); every other state falls back to the default table until its own slabs are
 * configured. The UI always allows a manual override — this is a suggestion engine, not a levy.
 */

import { ValidationError } from '@email-platform/domain-core/errors';
import type { StampDocumentType } from './stamp';

/** One slab: duty applies while `transactionValue <= upTo` (Infinity = open-ended). */
export interface DutySlab {
  upTo: number;
  duty: number;
}

type SlabTable = Partial<Record<StampDocumentType, DutySlab[]>> & { DEFAULT: DutySlab[] };

/** Kerala contract slabs from the reference doc (₹100 flat up to 50K … ₹10K above 50L). */
const CONTRACT_SLABS: DutySlab[] = [
  { upTo: 50_000, duty: 100 },
  { upTo: 100_000, duty: 200 },
  { upTo: 500_000, duty: 500 },
  { upTo: 1_000_000, duty: 1_000 },
  { upTo: 5_000_000, duty: 5_000 },
  { upTo: Infinity, duty: 10_000 },
];

const AFFIDAVIT_SLABS: DutySlab[] = [{ upTo: Infinity, duty: 200 }];

const KERALA: SlabTable = {
  CONTRACT: CONTRACT_SLABS,
  AGREEMENT: CONTRACT_SLABS,
  MOU: CONTRACT_SLABS,
  DEED: CONTRACT_SLABS,
  AFFIDAVIT: AFFIDAVIT_SLABS,
  DEFAULT: CONTRACT_SLABS,
};

/** Per-state slab tables; unlisted states use Kerala's table as the conservative default. */
const STATE_TABLES: Record<string, SlabTable> = {
  KL: KERALA,
};

export function calculateStampDuty(
  documentType: StampDocumentType,
  transactionValue: number,
  state: string,
): number {
  if (!Number.isFinite(transactionValue) || transactionValue < 0) {
    throw new ValidationError('the transaction value must be a non-negative amount');
  }
  const table = STATE_TABLES[state.trim().toUpperCase()] ?? KERALA;
  const slabs = table[documentType] ?? table.DEFAULT;
  const slab = slabs.find((s) => transactionValue <= s.upTo);
  if (!slab) throw new ValidationError('no duty slab covers this transaction value');
  return slab.duty;
}
