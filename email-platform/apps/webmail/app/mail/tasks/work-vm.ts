import 'server-only';
import {
  isActiveCycle,
  isOverdue,
  itemKey,
  type Cycle,
  type Project,
  type WorkItem,
  type WorkLabel,
  type WorkModule,
  type WorkState,
} from '@email-platform/tasks';
import { platform } from '@app/lib/platform';
import type {
  CycleVM,
  ItemDetailVM,
  ItemVM,
  LabelVM,
  MemberVM,
  ModuleVM,
  ProjectVM,
  RelationVM,
  StateVM,
} from './work-lib';

/** Today as an ISO date in server-local time (drives overdue + active-cycle flags). */
export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

export function toProjectVM(project: Project): ProjectVM {
  return {
    id: project.id,
    name: project.name,
    identifier: project.identifier,
    description: project.description,
    color: project.color,
    icon: project.icon,
    leadId: project.leadId ?? null,
    memberIds: project.memberIds,
  };
}

export function toStateVM(state: WorkState): StateVM {
  return {
    id: state.id,
    name: state.name,
    group: state.group,
    color: state.color,
    isDefault: state.isDefault,
  };
}

export function toLabelVM(label: WorkLabel): LabelVM {
  return { id: label.id, name: label.name, color: label.color };
}

export function toCycleVM(cycle: Cycle, today: string): CycleVM {
  return {
    id: cycle.id,
    name: cycle.name,
    description: cycle.description,
    startDate: cycle.startDate ?? null,
    endDate: cycle.endDate ?? null,
    active: isActiveCycle(cycle, today),
  };
}

export function toModuleVM(module: WorkModule): ModuleVM {
  return {
    id: module.id,
    name: module.name,
    description: module.description,
    status: module.status,
    leadId: module.leadId ?? null,
    startDate: module.startDate ?? null,
    endDate: module.endDate ?? null,
  };
}

export function toItemVM(
  item: WorkItem,
  project: Pick<Project, 'identifier'>,
  subCount: number,
  today: string,
): ItemVM {
  return {
    id: item.id,
    key: itemKey(project, item.seq),
    projectId: item.projectId,
    title: item.title,
    description: item.description,
    stateId: item.stateId,
    priority: item.priority,
    assigneeIds: item.assigneeIds,
    labelIds: item.labelIds,
    startDate: item.startDate ?? null,
    dueDate: item.dueDate ?? null,
    parentId: item.parentId ?? null,
    cycleId: item.cycleId ?? null,
    moduleIds: item.moduleIds,
    estimate: item.estimate ?? null,
    subCount,
    overdue: isOverdue(item, today),
    createdBy: item.createdBy,
    updatedAt: item.updatedAt,
    completedAt: item.completedAt ?? null,
  };
}

/**
 * Workspace member directory for pickers and name resolution: identity users plus the org
 * directory, plus any ids already referenced by projects so nothing renders as a bare email
 * without at least a derived name.
 */
export async function loadMembers(extraIds: string[] = []): Promise<MemberVM[]> {
  const byId = new Map<string, MemberVM>();
  const add = (id: string, name?: string) => {
    const existing = byId.get(id);
    if (!existing || (name && existing.name === fallbackName(id))) {
      byId.set(id, { id, name: name || fallbackName(id) });
    }
  };
  for (const user of await platform.identity.service.listUsers()) {
    add(user.email, user.displayName);
  }
  for (const entry of await platform.directory.list()) {
    add(entry.email, `${entry.firstName} ${entry.lastName}`.trim());
  }
  for (const project of await platform.work.listProjects()) {
    for (const id of project.memberIds) add(id);
  }
  for (const id of extraIds) add(id);
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function fallbackName(email: string): string {
  const local = email.split('@')[0] ?? email;
  return local
    .split(/[._-]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export interface ProjectContext {
  project: ProjectVM;
  states: StateVM[];
  labels: LabelVM[];
  cycles: CycleVM[];
  modules: ModuleVM[];
  items: ItemVM[];
  members: MemberVM[];
}

/** One call loading everything the project views need, mapped to client-safe VMs. */
export async function loadProjectContext(projectId: string): Promise<ProjectContext> {
  const today = todayIso();
  const [project, states, labels, cycles, modules, rawItems] = await Promise.all([
    platform.work.getProject(projectId),
    platform.work.listStates(projectId),
    platform.work.listLabels(projectId),
    platform.work.listCycles(projectId),
    platform.work.listModules(projectId),
    platform.work.listItems(projectId),
  ]);
  const childCount = new Map<string, number>();
  for (const item of rawItems) {
    if (item.parentId) childCount.set(item.parentId, (childCount.get(item.parentId) ?? 0) + 1);
  }
  const members = await loadMembers(project.memberIds);
  return {
    project: toProjectVM(project),
    states: states.map(toStateVM),
    labels: labels.map(toLabelVM),
    cycles: cycles.map((c) => toCycleVM(c, today)),
    modules: modules.map(toModuleVM),
    items: rawItems.map((i) => toItemVM(i, project, childCount.get(i.id) ?? 0, today)),
    members,
  };
}

/** Full detail payload for the peek panel / item page. */
export async function loadItemDetail(itemId: string): Promise<ItemDetailVM> {
  const today = todayIso();
  const item = await platform.work.getItem(itemId);
  const project = await platform.work.getProject(item.projectId);
  const [children, comments, activity, states] = await Promise.all([
    platform.work.listChildren(itemId),
    platform.work.listComments(itemId),
    platform.work.listActivity(itemId),
    platform.work.listStates(item.projectId),
  ]);
  const stateColor = new Map(states.map((s) => [s.id, s.color]));
  const relations: RelationVM[] = [];
  for (const rel of item.relations) {
    const other = await platform.work.getItem(rel.itemId).catch(() => null);
    if (!other) continue;
    const otherProject =
      other.projectId === item.projectId
        ? project
        : await platform.work.getProject(other.projectId);
    relations.push({
      type: rel.type,
      item: {
        id: other.id,
        key: itemKey(otherProject, other.seq),
        title: other.title,
        stateColor: stateColor.get(other.stateId) ?? '#6b7280',
      },
    });
  }
  const parent = item.parentId
    ? await platform.work.getItem(item.parentId).catch(() => null)
    : null;
  return {
    item: toItemVM(item, project, children.length, today),
    parent: parent
      ? { id: parent.id, key: itemKey(project, parent.seq), title: parent.title }
      : null,
    children: children.map((c) => toItemVM(c, project, 0, today)),
    relations,
    links: item.links.map((l) => ({ id: l.id, url: l.url, title: l.title })),
    comments: comments.map((c) => ({
      id: c.id,
      authorId: c.authorId,
      body: c.body,
      createdAt: c.createdAt,
      editedAt: c.editedAt ?? null,
    })),
    activity: activity.map((a) => ({
      id: a.id,
      actorId: a.actorId,
      at: a.at,
      field: a.field,
      from: a.from ?? null,
      to: a.to ?? null,
    })),
  };
}
