/**
 * Inbound disposition vocabulary shared across filter stages (SYS-INB-001/004/006).
 *
 * Ordered by increasing severity so a pipeline can always escalate to the
 * strongest disposition produced by any stage.
 */
export type Disposition = 'deliver' | 'banner' | 'spam' | 'quarantine' | 'reject';

const SEVERITY: Record<Disposition, number> = {
  deliver: 0,
  banner: 1,
  spam: 2,
  quarantine: 3,
  reject: 4,
};

export function escalate(a: Disposition, b: Disposition): Disposition {
  return SEVERITY[a] >= SEVERITY[b] ? a : b;
}

export function isMoreSevere(a: Disposition, b: Disposition): boolean {
  return SEVERITY[a] > SEVERITY[b];
}
