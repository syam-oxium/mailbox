import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Badge,
} from '@email-platform/ui';
import { Users, Send, ShieldCheck, ScrollText, ArrowRight } from 'lucide-react';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { PageShell } from '@app/components/page-shell';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const actor = getActor()!;
  const users = await platform.identity.service.listUsers();
  const policy = await platform.admin.getPolicy();
  const audit = await platform.admin.auditTrail(actor).catch(() => ({ entries: [], intact: true }));

  const stats = [
    {
      label: 'Users',
      value: users.length,
      hint: 'Provisioned accounts',
      icon: Users,
    },
    {
      label: 'Sending mode',
      value: policy.sendingMode,
      hint: 'Outbound transport (F2)',
      icon: Send,
    },
    {
      label: 'DMARC reject',
      value: policy.dmarcRejectEnforced ? 'enforced' : 'off',
      hint: 'Inbound auth',
      icon: ShieldCheck,
    },
    {
      label: 'Audit entries',
      value: audit.entries.length,
      hint: audit.intact ? 'Chain intact' : 'TAMPERED',
      icon: ScrollText,
    },
  ];

  const nextSteps = [
    {
      tag: 'Domains',
      text: 'Verify your sending domain and publish SPF, DKIM, and DMARC records.',
    },
    {
      tag: 'Users',
      text: 'Provision mailboxes and assign least-privilege roles.',
    },
    {
      tag: 'Policy',
      text: 'Confirm attachment controls and DMARC enforcement.',
    },
  ];

  return (
    <PageShell title="Dashboard" description="Organization health at a glance.">
      <div className="space-y-8">
        <section aria-labelledby="stats-heading">
          <h2 id="stats-heading" className="sr-only">
            Key statistics
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map((s) => {
              const Icon = s.icon;
              return (
                <Card key={s.label} className="shadow-card">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardDescription>{s.label}</CardDescription>
                      <span className="flex size-9 items-center justify-center rounded-xl bg-secondary/60 text-muted-foreground">
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                    </div>
                    <CardTitle className="text-2xl capitalize">{s.value}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">{s.hint}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="next-heading">
          <Card className="shadow-card">
            <CardHeader>
              <CardTitle asChild className="text-lg">
                <h2 id="next-heading">Recommended next steps</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {nextSteps.map((step) => (
                  <li
                    key={step.tag}
                    className="flex items-center gap-3 rounded-lg bg-secondary/50 px-3 py-2.5 text-sm"
                  >
                    <Badge variant="secondary">{step.tag}</Badge>
                    <ArrowRight
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>{step.text}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </section>
      </div>
    </PageShell>
  );
}
