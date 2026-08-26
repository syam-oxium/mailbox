import { platform, ensureSeeded } from '@app/lib/platform';
import { currentAuthoringActor } from '@app/lib/authoring-actor';
import { flattenBlocks, runsToPlainText } from '@email-platform/doc-authoring/domain/blocks';
import { PageShell } from '@app/components/page-shell';
import { TemplatesView, type TemplateItem } from './templates-view';

export const dynamic = 'force-dynamic';

export default async function TemplatesPage() {
  await ensureSeeded();
  const actor = currentAuthoringActor();
  const templates = await platform.authoring.listTemplates(actor);

  const templateItems: TemplateItem[] = templates.map((t) => ({
    id: t.id,
    title: t.title,
    category: t.category,
    blocks: t.content.length,
    // flattenBlocks so text living inside section columns previews too.
    preview: flattenBlocks(t.content)
      .filter((b) => 'runs' in b)
      .slice(0, 2)
      .map((b) => ('runs' in b ? runsToPlainText(b.runs) : ''))
      .join(' · '),
  }));

  return (
    <PageShell
      title="Templates"
      description="Reusable starting points — use one to create a new document."
      width="wide"
    >
      <TemplatesView templates={templateItems} />
    </PageShell>
  );
}
