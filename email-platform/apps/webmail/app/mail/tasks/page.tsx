import { platform, ensureSeeded } from '@app/lib/platform';
import { PageShell } from '@app/components/page-shell';
import { NewProjectButton } from './components/project-dialog';
import { OverviewClient, type OverviewData } from './overview-client';
import { loadMembers, todayIso, toItemVM, toProjectVM, toStateVM } from './work-vm';
import { TasksView, type TaskItem } from './tasks-view';

export const dynamic = 'force-dynamic';

/**
 * Workspace overview: My Work summary (assigned / overdue / completed), projects grid with
 * progress, and the personal checklist (the original lightweight to-do list) at the end.
 */
export default async function TasksPage() {
  await ensureSeeded();
  const me = platform.owner;
  const today = todayIso();

  const projects = await platform.work.listProjects();
  const projectVMs = [];
  const statesByProject: OverviewData['statesByProject'] = {};
  const itemsByProject: OverviewData['itemsByProject'] = {};
  for (const project of projects) {
    const [states, items] = await Promise.all([
      platform.work.listStates(project.id),
      platform.work.listItems(project.id),
    ]);
    projectVMs.push(toProjectVM(project));
    statesByProject[project.id] = states.map(toStateVM);
    itemsByProject[project.id] = items.map((i) => toItemVM(i, project, 0, today));
  }

  const assignedRaw = await platform.work.listAssignedItems(me);
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const assigned = assignedRaw
    .filter((i) => projectById.has(i.projectId))
    .map((i) => toItemVM(i, projectById.get(i.projectId)!, 0, today));
  const createdCount = (await platform.work.listCreatedItems(me)).length;
  const members = await loadMembers();

  const personal: TaskItem[] = (await platform.tasks.listTasks(me)).map((t) => ({
    id: t.id,
    title: t.title,
    done: t.done,
    dueDate: t.dueDate ?? null,
  }));

  const data: OverviewData = {
    me,
    members,
    projects: projectVMs,
    statesByProject,
    itemsByProject,
    assigned,
    createdCount,
  };

  return (
    <PageShell
      title="Projects"
      description="Plan, track and ship work across projects."
      width="wide"
      actions={<NewProjectButton />}
    >
      <OverviewClient data={data} />
      <section className="mt-10 space-y-3">
        <div>
          <h2 className="font-serif text-xl">Personal checklist</h2>
          <p className="text-sm text-muted-foreground">
            Quick private to-dos, separate from project work.
          </p>
        </div>
        <TasksView tasks={personal} />
      </section>
    </PageShell>
  );
}
