import { Badge } from '@email-platform/ui';
import { CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import type {
  CheckedDnsRecord,
  DnsRecordStatus,
  DnsRecordKind,
} from '@email-platform/identity-directory';
import { CopyButton } from './copy-button';

const KIND_LABEL: Record<DnsRecordKind, string> = {
  verification: 'Verify',
  mx: 'MX',
  spf: 'SPF',
  dkim: 'DKIM',
  dmarc: 'DMARC',
};

function StatusBadge({ status }: { status: DnsRecordStatus }) {
  if (status === 'verified') {
    return (
      <Badge variant="success" className="gap-1">
        <CheckCircle2 className="size-3.5" aria-hidden="true" />
        Verified
      </Badge>
    );
  }
  if (status === 'mismatch') {
    return (
      <Badge variant="destructive" className="gap-1">
        <AlertTriangle className="size-3.5" aria-hidden="true" />
        Mismatch
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1 text-muted-foreground">
      <Clock className="size-3.5" aria-hidden="true" />
      Not propagated
    </Badge>
  );
}

/**
 * The full deliverability record set for a domain with live DNS status — the platform equivalent of
 * a provider's "DNS records for <domain>" panel (MX / SPF / DKIM / DMARC + ownership TXT).
 */
export function DnsRecordsTable({ records }: { records: CheckedDnsRecord[] }) {
  return (
    <>
      <p className="mb-2 text-xs text-muted-foreground">
        Use <span className="font-medium text-foreground">Copy</span> and paste each{' '}
        <span className="font-medium text-foreground">Host</span> and{' '}
        <span className="font-medium text-foreground">Value</span> exactly as shown. The{' '}
        <code className="rounded bg-secondary/60 px-1 font-mono">v=…</code> /{' '}
        <code className="rounded bg-secondary/60 px-1 font-mono">…=</code> prefixes are part of the
        record — don&apos;t remove them or the record is invalid.
      </p>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">
            Required DNS records and their live verification status
          </caption>
          <thead>
            <tr className="border-b border-border bg-secondary/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th scope="col" className="px-3 py-2 font-medium">
                Record
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Type
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Host
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Value
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Priority
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {records.map((r, i) => (
              <tr
                key={`${r.kind}-${i}`}
                className="border-b border-border/60 last:border-0 align-top"
              >
                <td className="whitespace-nowrap px-3 py-3 font-medium">{KIND_LABEL[r.kind]}</td>
                <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{r.type}</td>
                <td className="whitespace-nowrap px-3 py-3 font-mono text-xs">
                  <span className="inline-flex items-center gap-1.5">
                    {r.host}
                    <CopyButton
                      value={r.host}
                      ariaLabel={`Copy ${KIND_LABEL[r.kind]} host ${r.host}`}
                      compact
                    />
                  </span>
                </td>
                <td className="px-3 py-3">
                  <div className="flex items-start gap-2">
                    <code className="block max-w-[26rem] break-all rounded bg-secondary/60 px-2 py-1 font-mono text-xs">
                      {r.value}
                    </code>
                    <CopyButton value={r.value} ariaLabel={`Copy ${KIND_LABEL[r.kind]} value`} />
                  </div>
                  <span className="mt-1 block text-xs text-muted-foreground">{r.purpose}</span>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">
                  {r.priority ?? '—'}
                </td>
                <td className="px-3 py-3">
                  <StatusBadge status={r.status} />
                  {r.detail ? (
                    <p className="mt-1 max-w-[16rem] text-xs text-destructive">{r.detail}</p>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
