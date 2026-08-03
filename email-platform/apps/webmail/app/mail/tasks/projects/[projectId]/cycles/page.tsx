import { loadProjectContext } from '../../../work-vm';
import { WorkProvider } from '../../../components/work-context';
import { CyclesClient } from './cycles-client';

export const dynamic = 'force-dynamic';

/** Cycles list: time-boxed iterations with progress; create/edit/delete inline. */
export default async function CyclesPage({ params }: { params: { projectId: string } }) {
  const ctx = await loadProjectContext(params.projectId);
  return (
    <div className="h-full overflow-y-auto px-4 py-4 scrollbar-soft md:px-6">
      <WorkProvider {...ctx}>
        <CyclesClient />
      </WorkProvider>
    </div>
  );
}
