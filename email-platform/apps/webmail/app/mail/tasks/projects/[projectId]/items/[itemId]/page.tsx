import { notFound } from 'next/navigation';
import { NotFoundError } from '@email-platform/domain-core';
import { loadItemDetail, loadProjectContext } from '../../../../work-vm';
import { WorkProvider } from '../../../../components/work-context';
import { ItemPageClient } from './item-page-client';

export const dynamic = 'force-dynamic';

/** Full-page work item view (deep-linkable form of the peek panel). */
export default async function ItemPage({
  params,
}: {
  params: { projectId: string; itemId: string };
}) {
  try {
    const [ctx, detail] = await Promise.all([
      loadProjectContext(params.projectId),
      loadItemDetail(params.itemId),
    ]);
    if (detail.item.projectId !== params.projectId) notFound();
    return (
      <div className="h-full overflow-y-auto px-4 py-4 scrollbar-soft md:px-6">
        <WorkProvider {...ctx}>
          <ItemPageClient initialDetail={detail} />
        </WorkProvider>
      </div>
    );
  } catch (error: unknown) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}
