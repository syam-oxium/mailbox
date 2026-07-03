import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@email-platform/ui';
import {
  Fingerprint,
  ShieldAlert,
  KeyRound,
  FileLock2,
  ScanFace,
  Lock,
  Network,
} from 'lucide-react';
import { PageShell } from '@app/components/page-shell';
import { platform } from '@app/lib/platform';

export const dynamic = 'force-dynamic';

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <Badge variant={ok ? 'secondary' : 'destructive'}>
      {ok ? '✓' : '⚠'} {label}
    </Badge>
  );
}

export default async function SecurityPage() {
  const config = await platform.security.config();
  const posture = await platform.security.posture();

  const controls = [
    {
      id: 'SYS-SEC-001',
      title: 'Two-step verification',
      desc: '2SV enforced for all users; admins on phishing-resistant methods; SMS excluded.',
      ok: config.twoStep.enforced && config.twoStep.adminRequirePhishingResistant,
      detail: config.twoStep.enforced ? 'Enforced' : 'Not enforced',
      Icon: Fingerprint,
    },
    {
      id: 'SYS-SEC-002',
      title: 'Anti-spoofing safety',
      desc: 'Banners on look-alike senders and actions on unauthenticated mail.',
      ok: posture.safetyEnabled,
      detail: posture.safetyEnabled ? 'Active' : 'Disabled',
      Icon: ShieldAlert,
    },
    {
      id: 'SYS-SEC-003',
      title: 'Protocol access (OAuth-only)',
      desc: 'Legacy IMAP/POP/SMTP password access disabled.',
      ok: posture.legacyPasswordDisabled,
      detail: posture.legacyPasswordDisabled
        ? 'Legacy passwords disabled'
        : 'Legacy access enabled',
      Icon: KeyRound,
    },
    {
      id: 'SYS-SEC-004',
      title: 'Data Loss Prevention',
      desc: 'Content scanning for sensitive data classes with graduated actions.',
      ok: config.dlpRules.length > 0,
      detail: `${config.dlpRules.length} rule(s) active`,
      Icon: FileLock2,
    },
    {
      id: 'SYS-SEC-005',
      title: 'Context-aware access',
      desc: 'Posture-based access for protected resources.',
      ok: config.contextAccess.mode !== 'off',
      detail: `Mode: ${config.contextAccess.mode}`,
      Icon: ScanFace,
    },
    {
      id: 'SYS-SEC-006',
      title: 'Client-side encryption',
      desc: 'CSE where a no-provider-access requirement exists.',
      ok: posture.cse.satisfied,
      detail: posture.cse.reason,
      Icon: Lock,
    },
    {
      id: 'SYS-SEC-007',
      title: 'TLS + MTA-STS',
      desc: 'TLS in transit verified; MTA-STS enforced.',
      ok: posture.tls.compliant,
      detail: posture.tls.compliant ? 'Enforced' : posture.tls.reasons.join(', '),
      Icon: Network,
    },
  ];

  return (
    <PageShell
      title="Security & access"
      description="Posture across identity, anti-spoofing, DLP, access, encryption, and transport."
    >
      <ul className="grid gap-4 sm:grid-cols-2">
        {controls.map((c) => {
          const { Icon } = c;
          return (
            <li key={c.id}>
              <Card className="h-full shadow-card">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                          c.ok
                            ? 'bg-secondary text-foreground'
                            : 'bg-destructive/10 text-destructive'
                        }`}
                      >
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <CardTitle className="text-base leading-tight">{c.title}</CardTitle>
                    </div>
                    <StatusPill ok={c.ok} label={c.detail} />
                  </div>
                  <CardDescription className="pt-1">{c.desc}</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="font-mono text-xs text-muted-foreground">{c.id}</p>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
    </PageShell>
  );
}
