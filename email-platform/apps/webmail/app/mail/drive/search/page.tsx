import { platform, ensureSeeded } from '@app/lib/platform';
import { PageShell } from '@app/components/page-shell';
import { DriveSearchView } from '../drive-search-view';
import { TYPE_OPTIONS, WHEN_OPTIONS, type DriveSearchFilters } from '../drive-search-filters';
import { toSearchVMs } from '../drive-vm';

export const dynamic = 'force-dynamic';

interface DriveSearchParams {
  q?: string;
  type?: string;
  when?: string;
  in?: string;
  trash?: string;
}

/** Relative windows resolve on the server so "last 7 days" means seven days before *now*. */
function afterDateFor(when: string): string | null {
  const days = when === '7d' ? 7 : when === '30d' ? 30 : when === '1y' ? 365 : 0;
  if (days === 0) return null;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Compose what the user typed with the chip filters into one service query string. */
function toServiceQuery(filters: DriveSearchFilters): string {
  const parts = [filters.q.trim()];
  if (filters.type !== 'any') parts.push(`type:${filters.type}`);
  const after = afterDateFor(filters.when);
  if (after) parts.push(`after:${after}`);
  if (filters.trash) parts.push('in:trash');
  return parts.filter(Boolean).join(' ');
}

/**
 * Drive search results (`/mail/drive/search?q=…`). The whole search lives in the URL — free text
 * plus type / modified / place — so a search can be shared, bookmarked and refreshed. Running it
 * here means results come from the same owner-scoped Drive service that renders the listing, and
 * nothing but the signed-in user's own nodes is ever scanned.
 */
export default async function DriveSearchPage({
  searchParams,
}: {
  searchParams: DriveSearchParams;
}) {
  await ensureSeeded();
  const email = platform.owner;

  const type = searchParams.type?.trim() ?? '';
  const when = searchParams.when?.trim() ?? '';
  const filters: DriveSearchFilters = {
    q: searchParams.q?.trim() ?? '',
    type: TYPE_OPTIONS.some((o) => o.value === type) ? type : 'any',
    when: WHEN_OPTIONS.some((o) => o.value === when) ? when : 'any',
    within: searchParams.in?.trim() || null,
    trash: searchParams.trash === '1',
  };

  // A stale or foreign folder id must not 404 the whole search — fall back to the whole Drive.
  let within = filters.within;
  let folderName: string | undefined;
  if (within) {
    try {
      const listing = await platform.drive.listFolder({ email }, within);
      folderName = listing.folder?.name;
    } catch {
      within = null;
    }
  }
  const scoped: DriveSearchFilters = { ...filters, within };

  const results = await platform.drive.search({ email }, toServiceQuery(scoped), {
    withinFolderId: scoped.trash ? null : within,
  });

  const chips = [
    scoped.type !== 'any' && {
      key: 'type' as const,
      label: TYPE_OPTIONS.find((o) => o.value === scoped.type)?.label ?? scoped.type,
    },
    scoped.when !== 'any' && {
      key: 'when' as const,
      label: WHEN_OPTIONS.find((o) => o.value === scoped.when)?.label ?? scoped.when,
    },
    scoped.trash && { key: 'place' as const, label: 'In trash' },
    !scoped.trash && within && { key: 'place' as const, label: `In “${folderName ?? 'folder'}”` },
  ].filter(Boolean) as { key: 'type' | 'when' | 'place'; label: string }[];

  return (
    <PageShell
      title="Search Drive"
      description="Find a file or folder anywhere in your Drive — by name, type, size or date."
      width="wide"
    >
      <DriveSearchView
        filters={scoped}
        chips={chips}
        results={toSearchVMs(results)}
        folderName={folderName}
      />
    </PageShell>
  );
}
