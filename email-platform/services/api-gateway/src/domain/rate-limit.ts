/**
 * Token-bucket rate limiter (Doc-1 SYS-INT-002 / abuse controls). Pure and deterministic given a
 * clock, so it is unit-testable and adapter-swappable (Redis in production).
 */
export interface BucketState {
  tokens: number;
  lastRefillMs: number;
}

export class TokenBucket {
  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
  ) {}

  initial(nowMs: number): BucketState {
    return { tokens: this.capacity, lastRefillMs: nowMs };
  }

  /** Returns the updated state and whether the request is allowed. */
  consume(state: BucketState, nowMs: number, cost = 1): { state: BucketState; allowed: boolean } {
    const elapsedSec = Math.max(0, (nowMs - state.lastRefillMs) / 1000);
    const refilled = Math.min(this.capacity, state.tokens + elapsedSec * this.refillPerSecond);
    if (refilled >= cost) {
      return { state: { tokens: refilled - cost, lastRefillMs: nowMs }, allowed: true };
    }
    return { state: { tokens: refilled, lastRefillMs: nowMs }, allowed: false };
  }
}
