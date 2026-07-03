/**
 * SYS-DEL-004 — Bounce/complaint suppression. Hard bounces and complainers are
 * suppressed automatically so they are excluded from future sends.
 */

export type SuppressReason = 'hard_bounce' | 'complaint' | 'unsubscribe' | 'manual';

export interface SuppressionEntry {
  address: string;
  reason: SuppressReason;
  at: Date;
}

export class SuppressionList {
  private entries = new Map<string, SuppressionEntry>();

  add(address: string, reason: SuppressReason, at: Date): void {
    const key = address.toLowerCase();
    if (!this.entries.has(key)) this.entries.set(key, { address, reason, at });
  }

  isSuppressed(address: string): boolean {
    return this.entries.has(address.toLowerCase());
  }

  reasonFor(address: string): SuppressReason | undefined {
    return this.entries.get(address.toLowerCase())?.reason;
  }

  /** Filter a recipient list down to sendable addresses. */
  filterSendable(recipients: string[]): string[] {
    return recipients.filter((r) => !this.isSuppressed(r));
  }

  all(): SuppressionEntry[] {
    return [...this.entries.values()];
  }
}
