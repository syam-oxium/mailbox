const AUTH_WINDOW_MS = 15 * 60_000;
const AUTH_BLOCK_AFTER = 8;

/**
 * Sliding-window auth-failure ledger per remote address, shared by the POP3 and submission
 * listeners. scrypt verification is deliberately expensive (~45 ms CPU), so unthrottled brute force
 * is both a credential and a CPU exhaustion problem: consecutive failures earn a growing tarpit,
 * and past the block threshold auth is refused outright until the window slides.
 */
export class AuthThrottle {
  private readonly byAddress = new Map<string, { fails: number; last: number }>();

  constructor(private readonly baseDelayMs: number) {}

  blocked(address: string): boolean {
    const rec = this.peek(address);
    return rec !== undefined && rec.fails >= AUTH_BLOCK_AFTER;
  }

  /** Record a failure; returns how long to stall before answering. */
  failed(address: string): number {
    const rec = this.peek(address) ?? { fails: 0, last: 0 };
    const next = { fails: rec.fails + 1, last: Date.now() };
    this.byAddress.set(address, next);
    // Entries are otherwise pruned lazily on lookup; sweep when the ledger grows large so an
    // attacker cycling source addresses cannot grow the map without bound.
    if (this.byAddress.size > 10_000) {
      const cutoff = Date.now() - AUTH_WINDOW_MS;
      for (const [addr, r] of this.byAddress) {
        if (r.last < cutoff) this.byAddress.delete(addr);
      }
    }
    return this.baseDelayMs * Math.min(next.fails, 4);
  }

  succeeded(address: string): void {
    this.byAddress.delete(address);
  }

  private peek(address: string): { fails: number; last: number } | undefined {
    const rec = this.byAddress.get(address);
    if (rec && Date.now() - rec.last > AUTH_WINDOW_MS) {
      this.byAddress.delete(address);
      return undefined;
    }
    return rec;
  }
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
