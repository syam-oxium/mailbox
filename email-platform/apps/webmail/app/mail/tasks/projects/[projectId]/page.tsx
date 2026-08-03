import { parseViewConfig } from '../../work-lib';
import { loadProjectContext } from '../../work-vm';
import { WorkProvider } from '../../components/work-context';
import { WorkItemsView } from '../../components/work-items-view';

export const dynamic = 'force-dynamic';

/** Work items hub: board / list / table / calendar, driven by URL search params. */
export default async function ProjectItemsPage({
  params,
  searchParams,
}: {
  params: { projectId: string };
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const ctx = await loadProjectContext(params.projectId);
  const config = parseViewConfig(searchParams);
  return (
    <div className="h-full px-4 py-4 md:px-6">
      <WorkProvider {...ctx}>
        <WorkItemsView config={config} />
      </WorkProvider>
    </div>
  );
}
