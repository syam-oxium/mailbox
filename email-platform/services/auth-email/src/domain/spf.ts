/**
 * SPF evaluation (Doc-1 SYS-AUTH-001). A pragmatic RFC 7208 subset: ip4 (with CIDR), include
 * (recursive), a/mx are treated as neutral pass-throughs when no resolver data exists, and `all`
 * with qualifiers. DNS is supplied as a pure lookup function so the domain stays I/O-free.
 */
export type SpfResult =
  'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | 'temperror' | 'permerror';

export type TxtLookup = (domain: string) => string[] | undefined;

const QUALIFIER: Record<string, SpfResult> = {
  '+': 'pass',
  '-': 'fail',
  '~': 'softfail',
  '?': 'neutral',
};

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    const v = Number(p);
    if (!Number.isInteger(v) || v < 0 || v > 255) return null;
    n = (n << 8) | v;
  }
  return n >>> 0;
}

function ipInCidr(ip: string, cidr: string): boolean {
  const [net, bitsRaw] = cidr.split('/');
  const bits = bitsRaw === undefined ? 32 : Number(bitsRaw);
  const ipInt = ipv4ToInt(ip);
  const netInt = ipv4ToInt(net ?? '');
  if (ipInt === null || netInt === null || bits < 0 || bits > 32) return false;
  if (bits === 0) return true;
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  return (ipInt & mask) === (netInt & mask);
}

function findSpfRecord(txts: string[] | undefined): string | undefined {
  return txts?.find((t) => t.toLowerCase().startsWith('v=spf1'));
}

export function evaluateSpf(
  domain: string,
  senderIp: string,
  lookup: TxtLookup,
  depth = 0,
): SpfResult {
  if (depth > 10) return 'permerror';
  const record = findSpfRecord(lookup(domain));
  if (!record) return depth === 0 ? 'none' : 'permerror';

  const terms = record.split(/\s+/).slice(1).filter(Boolean);
  for (const term of terms) {
    const qualifier = QUALIFIER[term[0] ?? ''] ? term[0]! : '+';
    const mech = QUALIFIER[term[0] ?? ''] ? term.slice(1) : term;
    const result = QUALIFIER[qualifier] ?? 'pass';

    if (mech === 'all') return result;
    if (mech.startsWith('ip4:')) {
      if (ipInCidr(senderIp, mech.slice(4))) return result;
      continue;
    }
    if (mech.startsWith('include:')) {
      const included = evaluateSpf(mech.slice(8), senderIp, lookup, depth + 1);
      if (included === 'pass') return result;
      continue;
    }
    // a, mx, exists, ptr: without resolver data we cannot assert a match — skip.
  }
  return 'neutral';
}
