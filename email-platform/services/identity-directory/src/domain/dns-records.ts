/**
 * SYS-FND-001 — Deliverability DNS record set.
 *
 * For a domain the customer delegates to this platform we issue the full record set that makes mail
 * authenticated and deliverable — the same shape a provider like Zoho publishes:
 *   • verification TXT  — proves ownership
 *   • MX                — routes inbound mail to our ingest servers
 *   • SPF  TXT          — authorizes our sending infrastructure
 *   • DKIM TXT          — publishes our per-domain public key so signatures validate
 *   • DMARC TXT         — sets the alignment/reporting policy
 *
 * This module is PURE: it builds the expected records and grades observed DNS against them. All DNS
 * I/O lives behind the DnsVerifierPort; all key material lives behind the DkimKeyGeneratorPort.
 */

export type DnsRecordKind = 'verification' | 'mx' | 'spf' | 'dkim' | 'dmarc';
export type DnsRecordType = 'TXT' | 'MX';

/** verified = published & matches; not_propagated = nothing found yet; mismatch = found but wrong. */
export type DnsRecordStatus = 'verified' | 'not_propagated' | 'mismatch';

/**
 * A graded record: the status plus, when the status alone would mislead, a human-facing explanation.
 * The `detail` matters most for CONFLICTS — the owner published exactly the value we issued, but a
 * leftover record from a previous provider coexists with it (extra MX, second SPF/DMARC). Without
 * the detail the console would say "Mismatch" against a value the owner can see is correct.
 */
export interface DnsGrade {
  status: DnsRecordStatus;
  detail?: string;
}

export interface RequiredDnsRecord {
  kind: DnsRecordKind;
  type: DnsRecordType;
  /** Host label relative to the domain, in provider convention ('@', '_dmarc', '<sel>._domainkey'). */
  host: string;
  /** Fully-qualified name to actually query in DNS. */
  fqdn: string;
  /** The exact value the owner must publish. */
  value: string;
  /** MX preference (undefined for TXT). */
  priority?: number;
  /** Human-facing explanation of why this record is needed. */
  purpose: string;
}

export interface CheckedDnsRecord extends RequiredDnsRecord {
  status: DnsRecordStatus;
  /** Explanation for non-obvious grades (e.g. a conflicting leftover record from a previous provider). */
  detail?: string;
}

/** Platform mail infrastructure the customer's records point at (deployment config). */
export interface MailDnsConfig {
  /** Inbound MX hosts (our ingest servers), in preference order. */
  mx: ReadonlyArray<{ host: string; priority: number }>;
  /** SPF mechanism authorizing our senders, e.g. 'include:_spf.groviamail.com'. */
  spfMechanism: string;
  /** DKIM selector label, e.g. 'grovia' (published at '<selector>._domainkey'). */
  dkimSelector: string;
  /** DMARC policy + aggregate-report mailbox. */
  dmarc: { policy: 'none' | 'quarantine' | 'reject'; rua: string };
}

const APEX = '@';

function fqdn(host: string, domain: string): string {
  return host === APEX ? domain : `${host}.${domain}`;
}

/** Normalize a DNS name for comparison: lower-case, strip a single trailing dot. */
export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\.$/, '');
}

/** Collapse all whitespace (DNS TXT chunking / manual line breaks) so values compare byte-for-byte. */
function stripWhitespace(value: string): string {
  return value.replace(/\s+/g, '');
}

export interface DnsRecordInputs {
  domain: string;
  verificationToken: string;
  dkimSelector: string;
  /** Base64 SPKI public key (the DKIM `p=` value). */
  dkimPublicKey: string;
}

export function verificationValue(token: string): string {
  return `email-platform-site-verification=${token}`;
}

export function spfValue(mechanism: string): string {
  return `v=spf1 ${mechanism} ~all`;
}

export function dkimValue(publicKey: string): string {
  return `v=DKIM1; k=rsa; p=${publicKey}`;
}

export function dmarcValue(policy: string, rua: string): string {
  return `v=DMARC1; p=${policy}; rua=mailto:${rua}; fo=1`;
}

/** Build the complete required record set for a domain. */
export function requiredDnsRecords(
  inputs: DnsRecordInputs,
  config: MailDnsConfig,
): RequiredDnsRecord[] {
  const { domain } = inputs;
  const records: RequiredDnsRecord[] = [
    {
      kind: 'verification',
      type: 'TXT',
      host: APEX,
      fqdn: fqdn(APEX, domain),
      value: verificationValue(inputs.verificationToken),
      purpose: 'Proves you own this domain before we route its mail.',
    },
  ];

  for (const mx of config.mx) {
    records.push({
      kind: 'mx',
      type: 'MX',
      host: APEX,
      fqdn: fqdn(APEX, domain),
      value: mx.host,
      priority: mx.priority,
      purpose: 'Routes inbound mail for this domain to our servers.',
    });
  }

  records.push({
    kind: 'spf',
    type: 'TXT',
    host: APEX,
    fqdn: fqdn(APEX, domain),
    value: spfValue(config.spfMechanism),
    purpose: 'Authorizes our infrastructure to send on behalf of this domain (SPF).',
  });

  const dkimHost = `${inputs.dkimSelector}._domainkey`;
  records.push({
    kind: 'dkim',
    type: 'TXT',
    host: dkimHost,
    fqdn: fqdn(dkimHost, domain),
    value: dkimValue(inputs.dkimPublicKey),
    purpose: 'Publishes the public key that validates our DKIM signatures.',
  });

  records.push({
    kind: 'dmarc',
    type: 'TXT',
    host: '_dmarc',
    fqdn: fqdn('_dmarc', domain),
    value: dmarcValue(config.dmarc.policy, config.dmarc.rua),
    purpose: 'Sets the DMARC alignment policy and reporting address.',
  });

  return records;
}

// ---- Grading (pure): compare a required record against what DNS actually returned ----

function gradeVerification(expected: string, txts: string[]): DnsGrade {
  if (txts.length === 0) return { status: 'not_propagated' };
  const token = expected.slice(expected.indexOf('=') + 1).trim();
  const hit = txts.some((t) => t.trim() === expected || t.trim() === token);
  return { status: hit ? 'verified' : 'mismatch' };
}

function gradeSpf(expected: string, txts: string[]): DnsGrade {
  const spf = txts.filter((t) => t.trim().toLowerCase().startsWith('v=spf1'));
  if (spf.length === 0) return { status: 'not_propagated' };
  // RFC 7208 §3.2: a domain may publish exactly ONE SPF record — more than one is a permanent
  // error ("permerror"), i.e. receivers treat SPF as broken even if one of the records is ours.
  // Registrars' bundled email products commonly leave a second record behind.
  if (spf.length > 1) {
    return {
      status: 'mismatch',
      detail:
        `${spf.length} SPF records are published, but DNS allows exactly one — receivers treat ` +
        `this as a permanent SPF failure. Delete the leftover record(s) so only ours remains.`,
    };
  }
  // Extract the mechanism (e.g. 'include:_spf.groviamail.com') from the expected value.
  const mechanism = expected
    .replace(/^v=spf1\s+/i, '')
    .replace(/\s+~all$/i, '')
    .trim()
    .toLowerCase();
  return { status: spf[0]!.toLowerCase().includes(mechanism) ? 'verified' : 'mismatch' };
}

function gradeDkim(expected: string, txts: string[]): DnsGrade {
  const dkim = txts.filter((t) => t.toLowerCase().includes('v=dkim1'));
  if (dkim.length === 0) return { status: 'not_propagated' };
  const expectedKey = stripWhitespace(expected.slice(expected.indexOf('p=') + 2));
  const hit = dkim.some((t) => {
    const idx = t.indexOf('p=');
    if (idx === -1) return false;
    return stripWhitespace(t.slice(idx + 2)) === expectedKey;
  });
  return { status: hit ? 'verified' : 'mismatch' };
}

/** Parse `key=value; key=value` DMARC tags into a lowercased map (whitespace-insensitive). */
function parseDmarcTags(record: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const part of record.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    const val = part
      .slice(eq + 1)
      .replace(/\s+/g, '')
      .toLowerCase();
    if (key) tags.set(key, val);
  }
  return tags;
}

/**
 * DMARC is "verified" only when the record we issued is actually the one published — not just any
 * `v=DMARC1` string. A foreign/left-over DMARC (e.g. a registrar default pointing rua elsewhere) or
 * a second conflicting record must NOT read as verified: per RFC 7489 §6.6.3, publishing more than
 * one DMARC record makes receivers ignore the policy entirely, so it is effectively broken.
 */
function gradeDmarc(expected: string, txts: string[]): DnsGrade {
  const [published, ...extra] = txts.filter((t) => t.trim().toLowerCase().startsWith('v=dmarc1'));
  if (published === undefined) return { status: 'not_propagated' };
  if (extra.length > 0) {
    // Multiple DMARC records ⇒ receivers treat the policy as absent (RFC 7489 §6.6.3).
    return {
      status: 'mismatch',
      detail:
        'More than one DMARC record is published — receivers ignore the policy entirely. ' +
        'Delete the leftover record so only ours remains.',
    };
  }
  const want = parseDmarcTags(expected);
  const got = parseDmarcTags(published);
  // Must enforce at least the policy we issued and report to our address (proves it's *our* record).
  const policyOk = !!want.get('p') && got.get('p') === want.get('p');
  const ruaOk = !!want.get('rua') && got.get('rua') === want.get('rua');
  return { status: policyOk && ruaOk ? 'verified' : 'mismatch' };
}

/**
 * Grade one of our MX records against everything published at the name. `platformHosts` is the full
 * set of exchanges we issue, so sibling platform MX records are not read as foreign.
 *
 * A foreign exchange coexisting with ours is graded as a conflict even when ours is present:
 * senders deliver to the LOWEST preference number first (RFC 5321 §5.1), so a leftover MX from a
 * previous mail provider — typically published at priority 0 by a registrar's bundled email product
 * — silently captures all inbound mail while a naive "our record exists" check stays green.
 */
export function gradeMx(
  expectedHost: string,
  observed: ReadonlyArray<{ exchange: string; priority: number }>,
  platformHosts: ReadonlyArray<string> = [expectedHost],
): DnsGrade {
  if (observed.length === 0) return { status: 'not_propagated' };
  const target = normalizeName(expectedHost);
  if (!observed.some((m) => normalizeName(m.exchange) === target)) return { status: 'mismatch' };
  const allowed = new Set(platformHosts.map(normalizeName));
  const foreign = observed.filter((m) => !allowed.has(normalizeName(m.exchange)));
  if (foreign.length > 0) {
    const list = foreign
      .map((m) => `${normalizeName(m.exchange)} (priority ${m.priority})`)
      .join(', ');
    return {
      status: 'mismatch',
      detail:
        `Conflicting MX records also exist: ${list}. Mail is delivered to the lowest-priority ` +
        `exchange, so records left over from a previous mail provider capture inbound mail — ` +
        `delete them.`,
    };
  }
  return { status: 'verified' };
}

/** Grade a TXT-family record against the observed TXT strings at its name. */
export function gradeTxt(record: RequiredDnsRecord, txts: string[]): DnsGrade {
  switch (record.kind) {
    case 'verification':
      return gradeVerification(record.value, txts);
    case 'spf':
      return gradeSpf(record.value, txts);
    case 'dkim':
      return gradeDkim(record.value, txts);
    case 'dmarc':
      return gradeDmarc(record.value, txts);
    default:
      return { status: 'not_propagated' };
  }
}
