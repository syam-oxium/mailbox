/**
 * Minimal in-process metrics registry for the signals the spec cares about (Doc-1 §12.8):
 * queue depth, delivery/deferral/bounce rates, spam-complaint rate, classification latency.
 */
export class Counter {
  private value = 0;
  constructor(readonly name: string) {}
  inc(by = 1): void {
    this.value += by;
  }
  get(): number {
    return this.value;
  }
}

export class Gauge {
  private value = 0;
  constructor(readonly name: string) {}
  set(v: number): void {
    this.value = v;
  }
  get(): number {
    return this.value;
  }
}

export class MetricsRegistry {
  private counters = new Map<string, Counter>();
  private gauges = new Map<string, Gauge>();

  counter(name: string): Counter {
    let c = this.counters.get(name);
    if (!c) {
      c = new Counter(name);
      this.counters.set(name, c);
    }
    return c;
  }

  gauge(name: string): Gauge {
    let g = this.gauges.get(name);
    if (!g) {
      g = new Gauge(name);
      this.gauges.set(name, g);
    }
    return g;
  }

  snapshot(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, v] of this.counters) out[k] = v.get();
    for (const [k, v] of this.gauges) out[k] = v.get();
    return out;
  }
}

export const metrics = new MetricsRegistry();
