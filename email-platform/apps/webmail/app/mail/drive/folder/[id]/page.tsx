import { notFound } from 'next/navigation';
import { platform, ensureSeeded } from '@app/lib/platform';
import { PageShell } from '@app/components/page-shell';
import { DriveView } from '../../drive-view';
import { folderOptions, loadUsage, toListingVMs } from '../../drive-vm';

export const dynamic = 'force-dynamic';

/** One folder inside the signed-in user's Drive. Unknown/foreign ids 404 (no existence leak). */
export default async function DriveFolderPage({ params }: { params: { id: string } }) {
  await ensureSeeded();
  const email = platform.owner;

  let listing;
  try {
    listing = await platform.drive.listFolder({ email }, params.id);
  } catch {
    notFound();
  }
  const [usage, options] = await Promise.all([loadUsage(email), folderOptions(email)]);
  const { entries, breadcrumb } = toListingVMs(listing);

  return (
    <PageShell
      title="Drive"
      description="Your files, stored on the server and counted against your organisation's share."
      width="wide"
    >
      <DriveView
        mode="browse"
        folderId={params.id}
        entries={entries}
        breadcrumb={breadcrumb}
        usage={usage}
        folderOptions={options}
      />
    </PageShell>
  );
}
