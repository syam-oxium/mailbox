import { Badge } from '@email-platform/ui';
import { ExternalLink } from 'lucide-react';
import type { DnsProviderDetection } from '@email-platform/identity-directory';

interface ProviderBadgeProps {
  /** Result of IdentityService.detectDnsProvider, or null when detection itself failed. */
  detection: DnsProviderDetection | null;
  domain: string;
}

/**
 * "DNS managed at <provider>" pill plus a deep link into the provider's DNS editor (SYS-FND-001),
 * so the operator lands on the exact screen where the records below get pasted. The Domain Connect
 * control-panel URL — published by the provider itself — beats our best-effort static table link.
 * Unknown or undetected providers render nothing; the records table already carries the manual path.
 */
export function ProviderBadge({ detection, domain }: ProviderBadgeProps) {
  const provider = detection?.provider ?? null;
  if (!provider) return null;

  const href = detection?.domainConnect?.urlControlPanel ?? provider.dnsManagementUrl(domain);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Badge variant="sky">DNS managed at {provider.displayName}</Badge>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Open your DNS settings at {provider.displayName}
        <ExternalLink className="size-3.5" aria-hidden="true" />
      </a>
    </div>
  );
}
