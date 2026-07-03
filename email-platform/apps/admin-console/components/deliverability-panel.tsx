import { Activity } from 'lucide-react';

export interface StreamRow {
  stream: string;
  delivered: number;
  bounced: number;
  complaints: number;
  dmarcAligned: boolean;
}

/**
 * Honest deliverability dashboard (Doc-2 UI-RISK-12, UI-RISK-15): presents Compliance Status, Spam
 * Rate, and Delivery Errors as a text/table — no fabricated "reputation score", no colour-only
 * signalling — with an explicit data-freshness note so users aren't given false confidence.
 */
export function DeliverabilityPanel({ rows, asOf }: { rows: StreamRow[]; asOf: string }) {
  return (
    <section
      aria-labelledby="deliv-h"
      className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-card"
    >
      <h2 id="deliv-h" className="flex items-center gap-2 text-lg font-semibold">
        <Activity className="size-4 text-muted-foreground" aria-hidden="true" />
        Deliverability
      </h2>
      <p className="text-sm text-muted-foreground">
        Figures are aggregates from provider feedback and may lag by up to 24–48 hours (as of {asOf}
        ). There is no single “reputation score”.
      </p>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <table className="w-full text-sm">
          <caption className="sr-only">Delivery metrics by sending stream</caption>
          <thead>
            <tr className="border-b border-border bg-secondary/50">
              <th scope="col" className="px-4 py-3 text-left font-semibold text-muted-foreground">
                Stream
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold text-muted-foreground">
                Delivered
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold text-muted-foreground">
                Bounced
              </th>
              <th scope="col" className="px-4 py-3 text-left font-semibold text-muted-foreground">
                Spam rate
              </th>
              <th scope="col" className="px-4 py-3 text-left font-semibold text-muted-foreground">
                DMARC
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const total = r.delivered + r.bounced;
              const spamRate = total > 0 ? (r.complaints / total) * 100 : 0;
              const breached = spamRate >= 0.3;
              return (
                <tr key={r.stream} className="border-t border-border">
                  <th scope="row" className="px-4 py-3 text-left font-medium">
                    {r.stream}
                  </th>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {r.delivered.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {r.bounced.toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <span className="tabular-nums">{spamRate.toFixed(2)}%</span>{' '}
                    {breached ? (
                      <span className="font-semibold text-destructive">⚠ over 0.3% threshold</span>
                    ) : (
                      <span className="text-muted-foreground">within threshold</span>
                    )}
                  </td>
                  <td className="px-4 py-3">{r.dmarcAligned ? 'Aligned' : 'Not aligned ⚠'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
