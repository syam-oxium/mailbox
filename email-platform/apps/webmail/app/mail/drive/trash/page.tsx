import { platform, ensureSeeded } from '@app/lib/platform';
import { PageShell } from '@app/components/page-shell';
import { DriveView } from '../drive-view';
import { loadUsage, toEntryVM } from '../drive-vm';

export const dynamic = 'force-dynamic';

/** Drive trash: trashed items keep counting against the organisation share until deleted forever. */
export default async function DriveTrashPage() {
  await ensureSeeded();
  const email = platform.owner;
  const [trashed, usage] = await Promise.all([
    platform.drive.listTrash({ email }),
    loadUsage(email),
  ]);

  return (
    <PageShell
      title="Drive"
      description="Items in the trash still use your organisation's storage until deleted forever."
      width="wide"
    >
      <DriveView
        mode="trash"
        folderId={null}
        entries={trashed.map(toEntryVM)}
        breadcrumb={[]}
        usage={usage}
        folderOptions={[]}
      />
    </PageShell>
  );
}
