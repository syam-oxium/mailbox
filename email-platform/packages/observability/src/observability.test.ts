import { describe, it, expect } from 'vitest';
import { Logger, type LogRecord } from './logger';
import { MetricsRegistry } from './metrics';

describe('observability/logger', () => {
  it('threads correlation id and context into records', () => {
    const records: LogRecord[] = [];
    const log = new Logger({ service: 'mta' }, (r) => records.push(r));
    log.withCorrelation('corr-1').info('queued', { messageId: 'm1' });
    expect(records[0]).toMatchObject({
      service: 'mta',
      correlationId: 'corr-1',
      msg: 'queued',
      messageId: 'm1',
      level: 'info',
    });
  });
});

describe('observability/metrics', () => {
  it('accumulates counters and gauges', () => {
    const reg = new MetricsRegistry();
    reg.counter('delivered').inc();
    reg.counter('delivered').inc(2);
    reg.gauge('queue_depth').set(5);
    expect(reg.snapshot()).toEqual({ delivered: 3, queue_depth: 5 });
  });
});
