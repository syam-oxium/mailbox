import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type { CheckedDnsRecord, DnsProviderDetection } from '@email-platform/identity-directory';
import { expectNoA11yViolations } from './axe';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@app/lib/actions', () => ({
  startDomainVerification: vi.fn(async () => ({ ok: true })),
  checkDomain: vi.fn(async () => ({ ok: true })),
  moveDomain: vi.fn(async () => ({ ok: true })),
}));
vi.mock('@app/lib/session', () => ({
  getActor: () => ({ userId: 'admin-1', roles: ['super_admin'] }),
}));

const listDomains = vi.fn(async (..._a: unknown[]): Promise<unknown[]> => []);
const listOrganizations = vi.fn(async (): Promise<unknown[]> => []);
const checkDnsRecords = vi.fn(async (..._a: unknown[]): Promise<unknown> => {
  throw new Error('dns unavailable');
});
const detectDnsProvider = vi.fn(async (..._a: unknown[]): Promise<unknown> => {
  throw new Error('detection unavailable');
});
vi.mock('@app/lib/platform', () => ({
  platform: {
    identity: {
      service: {
        listDomains: (...a: unknown[]) => listDomains(...a),
        listOrganizations: () => listOrganizations(),
        checkDnsRecords: (...a: unknown[]) => checkDnsRecords(...a),
        detectDnsProvider: (...a: unknown[]) => detectDnsProvider(...a),
      },
    },
  },
}));

import { ProviderBadge } from '@app/app/(admin)/domains/provider-badge';
import { AutoRecheck } from '@app/app/(admin)/domains/auto-recheck';
import { CopyAllButton, formatDnsRecordsText } from '@app/app/(admin)/domains/copy-all-button';
import DomainsPage from '@app/app/(admin)/domains/page';

const godaddyDetection: DnsProviderDetection = {
  provider: {
    id: 'godaddy',
    displayName: 'GoDaddy',
    dnsManagementUrl: (domain: string) =>
      `https://dcc.godaddy.com/control/portfolio/${domain}/settings?tab=dns`,
    supportsDomainConnect: true,
  },
  domainConnect: null,
  nsHosts: ['ns37.domaincontrol.com', 'ns38.domaincontrol.com'],
};

const sampleRecords: CheckedDnsRecord[] = [
  {
    kind: 'mx',
    type: 'MX',
    host: '@',
    fqdn: 'threadmail.space',
    value: 'mx1.threadmail.space',
    priority: 10,
    purpose: 'Routes inbound mail to the platform.',
    status: 'verified',
  },
  {
    kind: 'spf',
    type: 'TXT',
    host: '@',
    fqdn: 'threadmail.space',
    value: 'v=spf1 mx -all',
    purpose: 'Authorizes sending hosts.',
    status: 'not_propagated',
  },
];

describe('ProviderBadge (SYS-FND-001 provider deep link)', () => {
  it('shows the detected provider and a deep link into its DNS editor', () => {
    render(<ProviderBadge detection={godaddyDetection} domain="threadmail.space" />);
    expect(screen.getByText('DNS managed at GoDaddy')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Open your DNS settings at GoDaddy/ });
    expect(link).toHaveAttribute(
      'href',
      'https://dcc.godaddy.com/control/portfolio/threadmail.space/settings?tab=dns',
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('prefers the Domain Connect control-panel deep link when the provider published one', () => {
    const detection: DnsProviderDetection = {
      ...godaddyDetection,
      domainConnect: {
        providerId: 'godaddy.com',
        urlAPI: 'https://api.domainconnect.godaddy.com',
        urlControlPanel: 'https://dcc.godaddy.com/manage/threadmail.space/dns',
      },
    };
    render(<ProviderBadge detection={detection} domain="threadmail.space" />);
    expect(screen.getByRole('link', { name: /Open your DNS settings/ })).toHaveAttribute(
      'href',
      'https://dcc.godaddy.com/manage/threadmail.space/dns',
    );
  });

  it('renders nothing when no provider was detected', () => {
    const { container } = render(
      <ProviderBadge
        detection={{ provider: null, domainConnect: null, nsHosts: [] }}
        domain="threadmail.space"
      />,
    );
    expect(container).toBeEmptyDOMElement();
    const { container: nullContainer } = render(
      <ProviderBadge detection={null} domain="threadmail.space" />,
    );
    expect(nullContainer).toBeEmptyDOMElement();
  });

  it('has no axe violations', async () => {
    const { container } = render(
      <ProviderBadge detection={godaddyDetection} domain="threadmail.space" />,
    );
    await expectNoA11yViolations(container);
  });
});

describe('AutoRecheck (auto-refresh while records propagate)', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders nothing and never polls once verified', () => {
    const { container } = render(<AutoRecheck verified />);
    expect(container).toBeEmptyDOMElement();
    act(() => vi.advanceTimersByTime(120_000));
    expect(refresh).not.toHaveBeenCalled();
  });

  it('announces polling in a live region and refreshes every 30 seconds', () => {
    render(<AutoRecheck verified={false} />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent(/Checking DNS every 30s/);
    act(() => vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(60_000));
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('stops polling when verification flips true', () => {
    const { rerender, container } = render(<AutoRecheck verified={false} />);
    act(() => vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    rerender(<AutoRecheck verified />);
    act(() => vi.advanceTimersByTime(120_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();
  });

  it('gives up after 30 minutes instead of refreshing forever', () => {
    render(<AutoRecheck verified={false} />);
    act(() => vi.advanceTimersByTime(31 * 60_000));
    // Ticks at 30s intervals; the tick that crosses the 30-minute mark stops instead of refreshing.
    expect(refresh).toHaveBeenCalledTimes(59);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('has no axe violations while polling', async () => {
    vi.useRealTimers();
    const { container } = render(<AutoRecheck verified={false} />);
    await expectNoA11yViolations(container);
  });
});

describe('CopyAllButton (bulk copy of the record set)', () => {
  it('formats one tab-separated Type/Host/Value/Priority line per record', () => {
    expect(formatDnsRecordsText(sampleRecords)).toBe(
      'MX\t@\tmx1.threadmail.space\t10\nTXT\t@\tv=spf1 mx -all\t',
    );
  });

  it('copies the whole block via the execCommand fallback and confirms', async () => {
    let copiedText = '';
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: vi.fn(() => {
        copiedText = document.querySelector('textarea')?.value ?? '';
        return true;
      }),
    });
    render(<CopyAllButton records={sampleRecords} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy all DNS records' }));
    expect(await screen.findByText('Copied')).toBeInTheDocument();
    expect(copiedText).toBe(formatDnsRecordsText(sampleRecords));
  });

  it('has no axe violations', async () => {
    const { container } = render(<CopyAllButton records={sampleRecords} />);
    await expectNoA11yViolations(container);
  });
});

describe('DomainsPage provider integration', () => {
  beforeEach(() => {
    listDomains.mockReset();
    checkDnsRecords.mockReset();
    detectDnsProvider.mockReset();
  });

  it('shows the provider badge per domain and survives detection/check failures', async () => {
    listDomains.mockResolvedValue([
      { domain: 'threadmail.space', status: 'verified' },
      { domain: 'example.org', status: 'pending' },
    ]);
    checkDnsRecords.mockImplementation(async (_actor: unknown, domain: unknown) => {
      if (domain === 'threadmail.space') {
        return {
          registration: { domain, status: 'verified' },
          records: sampleRecords,
          allVerified: false,
        };
      }
      throw new Error('dns down');
    });
    detectDnsProvider.mockImplementation(async (_actor: unknown, domain: unknown) => {
      if (domain === 'threadmail.space') return godaddyDetection;
      throw new Error('detection down');
    });

    render(await DomainsPage());

    // Both domains render — a failing detection/check never crashes the page.
    expect(screen.getByRole('heading', { name: 'threadmail.space' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'example.org' })).toBeInTheDocument();
    expect(screen.getByText('DNS managed at GoDaddy')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open your DNS settings at GoDaddy/ })).toHaveAttribute(
      'href',
      'https://dcc.godaddy.com/control/portfolio/threadmail.space/settings?tab=dns',
    );
    // A pending domain keeps the auto-recheck live region on the page.
    expect(screen.getByText(/Checking DNS every 30s/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy all DNS records' })).toBeInTheDocument();
  });

  it('has no axe violations with a detected provider', async () => {
    listDomains.mockResolvedValue([{ domain: 'threadmail.space', status: 'verified' }]);
    checkDnsRecords.mockResolvedValue({
      registration: { domain: 'threadmail.space', status: 'verified' },
      records: sampleRecords,
      allVerified: true,
    });
    detectDnsProvider.mockResolvedValue(godaddyDetection);
    const { container } = render(await DomainsPage());
    await expectNoA11yViolations(container);
  });
});
