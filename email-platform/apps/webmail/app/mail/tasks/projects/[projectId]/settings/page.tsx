import { loadProjectContext } from '../../../work-vm';
import { WorkProvider } from '../../../components/work-context';
import { SettingsClient } from './settings-client';

export const dynamic = 'force-dynamic';

/** Project settings: general, workflow states, labels, members, danger zone. */
export default async function ProjectSettingsPage({
  params,
}: {
  params: { projectId: string };
}) {
  const ctx = await loadProjectContext(params.projectId);
  return (
    <div className="h-full overflow-y-auto px-4 py-4 scrollbar-soft md:px-6">
      <WorkProvider {...ctx}>
        <SettingsClient />
      </WorkProvider>
    </div>
  );
}
