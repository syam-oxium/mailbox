import { ensureSeeded, platform } from '@app/lib/platform';
import { PageShell } from '@app/components/page-shell';
import { PipelineBoard } from '../components/pipeline-board';
import { NewPipelineDialog } from '../components/pipeline-dialogs';
import { contactDisplayName } from '@email-platform/crm';
import { toContactVM, toPipelineVM } from '../crm-vm';
import type { PipelineVM } from '../crm-lib';

export const dynamic = 'force-dynamic';

/** Kanban boards, one per pipeline, with deals draggable across stages. */
export default async function CrmPipelinesPage() {
  await ensureSeeded();

  const [pipelines, contacts] = await Promise.all([
    platform.crm.pipelines.listPipelines(),
    platform.crm.contacts.listContacts(),
  ]);
  const contactNames = new Map(contacts.map((c) => [c.id, contactDisplayName(c)]));

  const boards: PipelineVM[] = await Promise.all(
    pipelines.map(async (pipeline) => {
      const [stages, deals] = await Promise.all([
        platform.crm.pipelines.listStages(pipeline.id),
        platform.crm.pipelines.listDeals(pipeline.id),
      ]);
      return toPipelineVM(pipeline, stages, deals, contactNames);
    }),
  );

  return (
    <PageShell
      title="Pipelines"
      description="Track deals from first message to closed won."
      width="wide"
      actions={<NewPipelineDialog />}
    >
      {boards.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No pipelines yet. Create one to start tracking deals — it comes with a default stage set
          you can adapt.
        </p>
      ) : (
        <div className="space-y-8">
          {boards.map((board) => (
            <PipelineBoard key={board.id} pipeline={board} contacts={contacts.map(toContactVM)} />
          ))}
        </div>
      )}
    </PageShell>
  );
}
