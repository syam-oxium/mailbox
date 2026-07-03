import { CreditCard } from 'lucide-react';
import { initials, avatarClass } from '@app/lib/ui-helpers';

export interface OrgBilling {
  org: string;
  plan: 'Starter' | 'Business' | 'Enterprise';
  seatsUsed: number;
  seatsLicensed: number;
}

/**
 * Billing/subscription surface (Doc-2 UI-ADM-006, multi-tenant F3): organizations, seats, and plans
 * presented accessibly as a table and role-gated.
 */
export function BillingPanel({ canView, rows }: { canView: boolean; rows: OrgBilling[] }) {
  if (!canView) {
    return (
      <p
        role="note"
        className="rounded-2xl border border-dashed border-border bg-card/50 p-6 text-center text-sm text-muted-foreground"
      >
        Billing is visible to billing administrators only.
      </p>
    );
  }
  return (
    <section aria-labelledby="billing-h" className="space-y-3">
      <h2 id="billing-h" className="flex items-center gap-2 text-lg font-semibold">
        <CreditCard className="size-5 text-muted-foreground" aria-hidden="true" />
        Billing &amp; seats
      </h2>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <table className="w-full text-sm">
          <caption className="sr-only">Organizations, plans, and seat usage</caption>
          <thead>
            <tr className="border-b border-border bg-secondary/50">
              <th scope="col" className="px-4 py-3 text-left font-semibold text-muted-foreground">
                Organization
              </th>
              <th scope="col" className="px-4 py-3 text-left font-semibold text-muted-foreground">
                Plan
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold text-muted-foreground">
                Seats used
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold text-muted-foreground">
                Licensed
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.org} className="border-t border-border">
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  <span className="flex items-center gap-3">
                    <span
                      className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${avatarClass(
                        r.org,
                      )}`}
                      aria-hidden="true"
                    >
                      {initials(r.org)}
                    </span>
                    <span className="font-medium text-foreground">{r.org}</span>
                  </span>
                </th>
                <td className="px-4 py-3">{r.plan}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {r.seatsUsed}
                  {r.seatsUsed > r.seatsLicensed ? (
                    <span className="font-semibold text-destructive">
                      {' '}
                      <span aria-hidden="true">⚠</span> over licence
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{r.seatsLicensed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
