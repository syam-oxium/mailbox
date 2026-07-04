import { platform, ensureSeeded } from '@app/lib/platform';
import { PageShell } from '@app/components/page-shell';
import { TasksView, type TaskItem } from './tasks-view';

export const dynamic = 'force-dynamic';

export default async function TasksPage() {
  await ensureSeeded();
  const tasks = await platform.tasks.listTasks(platform.owner);
  const items: TaskItem[] = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    done: t.done,
    dueDate: t.dueDate ?? null,
  }));

  return (
    <PageShell title="Tasks" description="Your personal to-do list.">
      <TasksView tasks={items} />
    </PageShell>
  );
}
