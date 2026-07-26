import { platform, ensureSeeded } from '@app/lib/platform';
import { currentAuthoringActor } from '@app/lib/authoring-actor';
import { flattenBlocks, runsToPlainText } from '@email-platform/doc-authoring/domain/blocks';
import { PageShell } from '@app/components/page-shell';
import { TemplatesView, type DraftItem, type TemplateItem } from './templates-view';

export const dynamic = 'force-dynamic';

export default async function TemplatesPage() {
  await ensureSeeded();
  const actor = currentAuthoringActor();
  const [templates, drafts] = await Promise.all([
    platform.authoring.listTemplates(actor),
    platform.authoring.listDocuments(actor),
  ]);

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

  const draftItems: DraftItem[] = drafts
    .filter((d) => d.status === 'draft')
    .map((d) => ({ id: d.id, title: d.title, blocks: d.content.length, updatedAt: d.updatedAt }));

  return (
    <PageShell
      title="Create a document"
      description="Start from a blank document or one of your templates."
      width="wide"
    >
      <TemplatesView templates={templateItems} drafts={draftItems} />
    </PageShell>
  );
}
