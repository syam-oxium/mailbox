import {
  computeView,
  isReleaseBlocked,
  type StreamMetrics,
  type DeliverabilityView,
} from '../domain/telemetry';
import { SuppressionList, type SuppressReason } from '../domain/suppression';
import { buildUnsubscribeHeaders, isValidOneClickPost } from '../domain/unsubscribe';

export interface Clock {
  now(): Date;
}

export interface BlocklistMonitor {
  /** SYS-DEL-006 — listed IPs/domains observed on DNSBLs. */
  listings(): Promise<{ entity: string; blocklist: string }[]>;
}

export interface DeliverabilityDeps {
  clock: Clock;
  blocklist: BlocklistMonitor;
}

export class DeliverabilityService {
  readonly suppression = new SuppressionList();
  private metrics = new Map<string, StreamMetrics>();

  constructor(private readonly deps: DeliverabilityDeps) {}

  // SYS-DEL-001 — ingest per-stream telemetry.
  ingest(metrics: StreamMetrics): void {
    this.metrics.set(metrics.stream, metrics);
  }

  views(): DeliverabilityView[] {
    return [...this.metrics.values()].map(computeView);
  }

  // SYS-DEL-002 — compliance gate.
  releaseStatus(): { blocked: boolean; failing: string[] } {
    return isReleaseBlocked(this.views());
  }

  // SYS-DEL-003 — spam rate for a stream.
  spamRate(stream: string): number {
    const m = this.metrics.get(stream);
    return m ? computeView(m).spamRate : 0;
  }

  // SYS-DEL-004 — auto-suppression.
  suppress(address: string, reason: SuppressReason): void {
    this.suppression.add(address, reason, this.deps.clock.now());
  }

  /** Process bounce/complaint feedback, auto-suppressing hard bounces + complaints. */
  processFeedback(events: { address: string; type: 'hard_bounce' | 'complaint' }[]): number {
    let suppressed = 0;
    for (const e of events) {
      this.suppression.add(e.address, e.type, this.deps.clock.now());
      suppressed += 1;
    }
    return suppressed;
  }

  sendableRecipients(recipients: string[]): string[] {
    return this.suppression.filterSendable(recipients);
  }

  // SYS-DEL-006 — blocklist monitoring.
  async blocklistListings(): Promise<{ entity: string; blocklist: string }[]> {
    return this.deps.blocklist.listings();
  }

  // SYS-DEL-007 — one-click unsubscribe.
  unsubscribeHeaders(url: string, mailto?: string) {
    return buildUnsubscribeHeaders(url, mailto);
  }

  handleOneClick(address: string, body: string): boolean {
    if (!isValidOneClickPost(body)) return false;
    this.suppression.add(address, 'unsubscribe', this.deps.clock.now());
    return true;
  }
}
