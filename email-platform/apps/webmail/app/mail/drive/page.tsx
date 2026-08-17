import { platform, ensureSeeded } from '@app/lib/platform';
import { PageShell } from '@app/components/page-shell';
import { DriveView } from './drive-view';
import { folderOptions, loadUsage, toListingVMs } from './drive-vm';

export const dynamic = 'force-dynamic';

/** Drive root: the signed-in user's "My Drive". */
export default async function DrivePage() {
  await ensureSeeded();
  const email = platform.owner;
  const [listing, usage, options] = await Promise.all([
    platform.drive.listFolder({ email }, null),
    loadUsage(email),
    folderOptions(email),
  ]);
  const { entries, breadcrumb } = toListingVMs(listing);

  return (
    <PageShell
      title="Drive"
      description="Your files, stored on the server and counted against your organisation's share."
      width="wide"
    >
      <DriveView
        mode="browse"
        folderId={null}
        entries={entries}
        breadcrumb={breadcrumb}
        usage={usage}
        folderOptions={options}
      />
    </PageShell>
  );
}
