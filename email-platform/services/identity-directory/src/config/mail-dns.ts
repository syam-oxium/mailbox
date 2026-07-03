import type { MailDnsConfig } from '../domain/dns-records';

/**
 * Resolves the platform mail-infrastructure config the customer's DNS points at. Everything is
 * overridable via environment so a deployment can point MX/SPF/DKIM/DMARC at its real servers
 * without a code change. Defaults describe the platform's own mail domain.
 */
type Env = Record<string, string | undefined>;

export function readMailDnsConfig(env: Env = process.env): MailDnsConfig {
  const platform = env.MAIL_PLATFORM_DOMAIN?.trim() || 'groviamail.com';

  const mx = env.MAIL_MX
    ? env.MAIL_MX.split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map((entry) => {
          const [host, priority] = entry.split(':');
          return { host: (host ?? entry).trim(), priority: Number(priority ?? 10) };
        })
    : [
        { host: `mx1.${platform}`, priority: 10 },
        { host: `mx2.${platform}`, priority: 20 },
      ];

  const policyRaw = env.MAIL_DMARC_POLICY?.trim();
  const policy: MailDnsConfig['dmarc']['policy'] =
    policyRaw === 'none' || policyRaw === 'reject' ? policyRaw : 'quarantine';

  return {
    mx,
    spfMechanism: env.MAIL_SPF_MECHANISM?.trim() || `include:_spf.${platform}`,
    dkimSelector: env.MAIL_DKIM_SELECTOR?.trim() || 'grovia',
    dmarc: {
      policy,
      rua: env.MAIL_DMARC_RUA?.trim() || `dmarc@${platform}`,
    },
  };
}

/** Static default config (used when no environment overrides are supplied). */
export const DEFAULT_MAIL_DNS_CONFIG: MailDnsConfig = readMailDnsConfig({});
