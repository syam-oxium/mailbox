/**
 * SYS-INT-002 — Every integrated sending source must be folded into the
 * authentication stack (SPF include and/or DKIM), with DMARC alignment
 * re-verified after each addition. "Fold it in, or it gets quarantined."
 */

export interface SendingSource {
  id: string;
  name: string;
  /** e.g. an SPF include token like `include:relay.example.net`. */
  spfInclude?: string;
  /** DKIM selector published for this source. */
  dkimSelector?: string;
  /** The 5322.From domain this source sends as. */
  fromDomain: string;
}

export interface AuthStackState {
  spfIncludes: string[];
  dkimSelectors: string[];
  orgDomain: string;
}

export interface FoldResult {
  ok: boolean;
  dmarcAligned: boolean;
  reasons: string[];
  nextState: AuthStackState;
}

/**
 * Fold a new sending source into the auth stack and re-verify DMARC alignment.
 * A source aligns only if it contributes SPF (with matching org domain) or DKIM.
 */
export function foldInSource(state: AuthStackState, source: SendingSource): FoldResult {
  const reasons: string[] = [];
  const spfIncludes = [...state.spfIncludes];
  const dkimSelectors = [...state.dkimSelectors];

  if (source.spfInclude) {
    if (!spfIncludes.includes(source.spfInclude)) spfIncludes.push(source.spfInclude);
  }
  if (source.dkimSelector) {
    if (!dkimSelectors.includes(source.dkimSelector)) dkimSelectors.push(source.dkimSelector);
  }

  const spfOk = Boolean(source.spfInclude);
  const dkimOk = Boolean(source.dkimSelector);
  const domainAligned =
    source.fromDomain === state.orgDomain || source.fromDomain.endsWith(`.${state.orgDomain}`);

  if (!spfOk && !dkimOk) reasons.push('source-contributes-no-spf-or-dkim');
  if (!domainAligned) reasons.push('from-domain-not-aligned-with-org-domain');

  // DMARC passes when at least one aligned mechanism authenticates.
  const dmarcAligned = domainAligned && (spfOk || dkimOk);
  if (!dmarcAligned) reasons.push('dmarc-alignment-would-fail');

  return {
    ok: dmarcAligned,
    dmarcAligned,
    reasons,
    nextState: { ...state, spfIncludes, dkimSelectors },
  };
}
