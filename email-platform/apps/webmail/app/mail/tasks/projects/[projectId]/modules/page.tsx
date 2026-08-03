import { loadProjectContext } from '../../../work-vm';
import { WorkProvider } from '../../../components/work-context';
import { ModulesClient } from './modules-client';

export const dynamic = 'force-dynamic';

/** Modules list: feature-scoped groupings with lifecycle status and progress. */
export default async function ModulesPage({ params }: { params: { projectId: string } }) {
  const ctx = await loadProjectContext(params.projectId);
  return (
    <div className="h-full overflow-y-auto px-4 py-4 scrollbar-soft md:px-6">
      <WorkProvider {...ctx}>
        <ModulesClient />
      </WorkProvider>
    </div>
  );
}
