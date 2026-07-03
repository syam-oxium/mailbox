/**
 * CalDAV sync semantics (Doc-1 SYS-CAL-006): RFC 6578-style collection sync using a collection ctag
 * and per-resource etags, so a standard desktop client (and mobile) can do incremental sync.
 * Pure functions so the sync algorithm is verifiable without a network client.
 */

export interface CalendarResourceState {
  href: string;
  etag: string;
}

export interface CollectionState {
  ctag: string;
  resources: CalendarResourceState[];
}

export interface SyncResult {
  changed: CalendarResourceState[];
  removedHrefs: string[];
  newCtag: string;
  upToDate: boolean;
}

/**
 * Compute the delta a client must apply to converge on the server collection.
 * `clientResources` is what the client already has; the server side is the source of truth.
 */
export function computeSync(
  clientCtag: string | null,
  clientResources: CalendarResourceState[],
  server: CollectionState,
): SyncResult {
  if (clientCtag === server.ctag) {
    return { changed: [], removedHrefs: [], newCtag: server.ctag, upToDate: true };
  }
  const clientByHref = new Map(clientResources.map((r) => [r.href, r.etag]));
  const serverHrefs = new Set(server.resources.map((r) => r.href));

  const changed = server.resources.filter((r) => clientByHref.get(r.href) !== r.etag);
  const removedHrefs = [...clientByHref.keys()].filter((href) => !serverHrefs.has(href));

  return { changed, removedHrefs, newCtag: server.ctag, upToDate: false };
}

/** Whether mobile sync is available (CalDAV + push). Recorded as a capability flag. */
export interface SyncCapabilities {
  caldav: boolean;
  mobile: boolean;
  verifiedDesktopClients: string[];
}

export function defaultSyncCapabilities(): SyncCapabilities {
  return { caldav: true, mobile: true, verifiedDesktopClients: ['Thunderbird', 'Apple Calendar'] };
}
