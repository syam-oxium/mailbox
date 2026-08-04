import { NotFoundError, ValidationError } from '@email-platform/domain-core';
import { deriveIdentifier, isValidIdentifier, itemKey, type Project } from '../domain/work-project';
import {
  compareStates,
  DEFAULT_STATES,
  type StateGroup,
  type WorkState,
} from '../domain/work-state';
import {
  MODULE_STATUSES,
  type Cycle,
  type ModuleStatus,
  type WorkLabel,
  type WorkModule,
} from '../domain/work-meta';
import {
  inverseRelation,
  PRIORITIES,
  type Priority,
  type RelationType,
  type WorkItem,
} from '../domain/work-item';
import type { WorkActivity, WorkComment } from '../domain/work-collab';
import type { Clock, IdGenerator } from '../ports/outbound/repositories';
import type { WorkRepo } from '../ports/outbound/work-repos';
import { diffList, diffScalar, type FieldChange } from './work-diff';

export interface WorkDeps {
  repo: WorkRepo;
  clock: Clock;
  ids: IdGenerator;
}

export interface CreateProjectInput {
  name: string;
  identifier?: string;
  description?: string;
  color?: string;
  icon?: string;
  leadId?: string | null;
  memberIds?: string[];
}

export interface UpdateProjectPatch {
  name?: string;
  identifier?: string;
  description?: string;
  color?: string;
  icon?: string;
  leadId?: string | null;
  memberIds?: string[];
}

export interface CreateItemInput {
  title: string;
  description?: string;
  stateId?: string;
  priority?: Priority;
  assigneeIds?: string[];
  labelIds?: string[];
  startDate?: string | null;
  dueDate?: string | null;
  parentId?: string | null;
  cycleId?: string | null;
  moduleIds?: string[];
  estimate?: number | null;
}

export interface UpdateItemPatch extends Partial<CreateItemInput> {}

export interface CycleInput {
  name: string;
  description?: string;
  startDate?: string | null;
  endDate?: string | null;
}

export interface ModuleInput {
  name: string;
  description?: string;
  status?: ModuleStatus;
  leadId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}

const PROJECT_COLORS = [
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#f59e0b',
  '#10b981',
  '#06b6d4',
  '#f97316',
  '#6366f1',
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Deterministic palette pick so a given name always gets the same accent color. */
function paletteColor(name: string): string {
  return PROJECT_COLORS[Math.abs(hashCode(name)) % PROJECT_COLORS.length] ?? '#3b82f6';
}

function assertIsoDate(value: string | null | undefined, field: string): void {
  if (value != null && value !== '' && !ISO_DATE_RE.test(value)) {
    throw new ValidationError(`${field} must be an ISO date (YYYY-MM-DD)`);
  }
}

function normDate(value: string | null | undefined): string | null {
  return value ? value : null;
}

function dedupe(values: readonly string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

/**
 * SYS-TSK-002 — Plane-style work management: projects with editable state sets, labelled and
 * prioritised work items with sub-items/relations/links, cycles, modules, comments and an
 * append-only activity trail. Every mutation validates cross-aggregate references so a repo
 * can never hold an item pointing at another project's state, cycle, label or module.
 */
export class WorkService {
  constructor(private readonly deps: WorkDeps) {}

  // ---------------------------------------------------------------- projects

  async createProject(actorId: string, input: CreateProjectInput): Promise<Project> {
    const name = input.name?.trim() ?? '';
    if (!name) throw new ValidationError('a project needs a name');
    const identifier = (input.identifier?.trim() || deriveIdentifier(name)).toUpperCase();
    if (!isValidIdentifier(identifier)) {
      throw new ValidationError('identifier must be 1–6 letters/digits starting with a letter');
    }
    await this.assertIdentifierFree(identifier);
    const now = this.deps.clock.now().toISOString();
    const project: Project = {
      id: this.deps.ids.next('prj'),
      name,
      identifier,
      description: input.description?.trim() || undefined,
      color: input.color || paletteColor(name),
      icon: input.icon?.trim() || undefined,
      leadId: input.leadId ?? null,
      memberIds: dedupe([
        actorId,
        ...(input.leadId ? [input.leadId] : []),
        ...(input.memberIds ?? []),
      ]),
      nextSeq: 1,
      createdBy: actorId,
      createdAt: now,
    };
    await this.deps.repo.projects.save(project);
    for (const [i, seed] of DEFAULT_STATES.entries()) {
      await this.deps.repo.states.save({
        id: this.deps.ids.next('sta'),
        projectId: project.id,
        name: seed.name,
        group: seed.group,
        color: seed.color,
        order: i,
        isDefault: seed.isDefault,
      });
    }
    return project;
  }

  async updateProject(id: string, patch: UpdateProjectPatch): Promise<Project> {
    const existing = await this.requireProject(id);
    const name = patch.name !== undefined ? patch.name.trim() : existing.name;
    if (!name) throw new ValidationError('a project needs a name');
    let identifier = existing.identifier;
    if (patch.identifier !== undefined && patch.identifier.trim().toUpperCase() !== identifier) {
      identifier = patch.identifier.trim().toUpperCase();
      if (!isValidIdentifier(identifier)) {
        throw new ValidationError('identifier must be 1–6 letters/digits starting with a letter');
      }
      await this.assertIdentifierFree(identifier);
    }
    const updated: Project = {
      ...existing,
      name,
      identifier,
      description:
        patch.description !== undefined
          ? patch.description.trim() || undefined
          : existing.description,
      color: patch.color ?? existing.color,
      icon: patch.icon !== undefined ? patch.icon.trim() || undefined : existing.icon,
      leadId: patch.leadId !== undefined ? patch.leadId : existing.leadId,
      memberIds: patch.memberIds !== undefined ? dedupe(patch.memberIds) : existing.memberIds,
    };
    await this.deps.repo.projects.save(updated);
    return updated;
  }

  async archiveProject(id: string): Promise<Project> {
    const project = await this.requireProject(id);
    const updated = { ...project, archivedAt: this.deps.clock.now().toISOString() };
    await this.deps.repo.projects.save(updated);
    return updated;
  }

  async restoreProject(id: string): Promise<Project> {
    const project = await this.requireProject(id);
    const updated = { ...project, archivedAt: null };
    await this.deps.repo.projects.save(updated);
    return updated;
  }

  /** Hard delete with full cascade (items, states, labels, cycles, modules, comments, activity). */
  async deleteProject(id: string): Promise<void> {
    await this.requireProject(id);
    const r = this.deps.repo;
    for (const item of await this.listItems(id, { includeArchived: true })) {
      await this.purgeItemRecords(item.id);
      await r.items.delete(item.id);
    }
    for (const s of (await r.states.list()).filter((s) => s.projectId === id)) {
      await r.states.delete(s.id);
    }
    for (const l of (await r.labels.list()).filter((l) => l.projectId === id)) {
      await r.labels.delete(l.id);
    }
    for (const c of (await r.cycles.list()).filter((c) => c.projectId === id)) {
      await r.cycles.delete(c.id);
    }
    for (const m of (await r.modules.list()).filter((m) => m.projectId === id)) {
      await r.modules.delete(m.id);
    }
    await r.projects.delete(id);
  }

  async listProjects(opts: { includeArchived?: boolean } = {}): Promise<Project[]> {
    const all = await this.deps.repo.projects.list();
    const live = opts.includeArchived ? all : all.filter((p) => !p.archivedAt);
    return [...live].sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name),
    );
  }

  async getProject(id: string): Promise<Project> {
    return this.requireProject(id);
  }

  // ------------------------------------------------------------------ states

  async listStates(projectId: string): Promise<WorkState[]> {
    const states = (await this.deps.repo.states.list()).filter((s) => s.projectId === projectId);
    return states.sort(compareStates);
  }

  async createState(
    projectId: string,
    input: { name: string; group: StateGroup; color?: string },
  ): Promise<WorkState> {
    await this.requireProject(projectId);
    const name = input.name?.trim() ?? '';
    if (!name) throw new ValidationError('a state needs a name');
    const siblings = await this.listStates(projectId);
    const state: WorkState = {
      id: this.deps.ids.next('sta'),
      projectId,
      name,
      group: input.group,
      color: input.color || '#6b7280',
      order:
        Math.max(-1, ...siblings.filter((s) => s.group === input.group).map((s) => s.order)) + 1,
      isDefault: siblings.length === 0,
    };
    await this.deps.repo.states.save(state);
    return state;
  }

  async updateState(
    id: string,
    patch: { name?: string; color?: string; group?: StateGroup; order?: number },
  ): Promise<WorkState> {
    const existing = await this.requireState(id);
    const name = patch.name !== undefined ? patch.name.trim() : existing.name;
    if (!name) throw new ValidationError('a state needs a name');
    const updated: WorkState = {
      ...existing,
      name,
      color: patch.color ?? existing.color,
      group: patch.group ?? existing.group,
      order: patch.order ?? existing.order,
    };
    await this.deps.repo.states.save(updated);
    return updated;
  }

  /** Make this state the default for new items; exactly one default per project. */
  async setDefaultState(id: string): Promise<WorkState> {
    const target = await this.requireState(id);
    for (const s of await this.listStates(target.projectId)) {
      if (s.isDefault && s.id !== id) await this.deps.repo.states.save({ ...s, isDefault: false });
    }
    const updated = { ...target, isDefault: true };
    await this.deps.repo.states.save(updated);
    return updated;
  }

  /** Items in the deleted state move to the project default (recorded in their activity). */
  async deleteState(actorId: string, id: string): Promise<void> {
    const state = await this.requireState(id);
    if (state.isDefault) throw new ValidationError('the default state cannot be deleted');
    const fallback = (await this.listStates(state.projectId)).find((s) => s.isDefault);
    if (!fallback) throw new ValidationError('project has no default state to fall back to');
    const items = (await this.deps.repo.items.list()).filter((i) => i.stateId === id);
    for (const item of items) {
      await this.updateItem(actorId, item.id, { stateId: fallback.id });
    }
    await this.deps.repo.states.delete(id);
  }

  // ------------------------------------------------------------------ labels

  async listLabels(projectId: string): Promise<WorkLabel[]> {
    const labels = (await this.deps.repo.labels.list()).filter((l) => l.projectId === projectId);
    return labels.sort((a, b) => a.name.localeCompare(b.name));
  }

  async createLabel(
    projectId: string,
    input: { name: string; color?: string },
  ): Promise<WorkLabel> {
    await this.requireProject(projectId);
    const name = input.name?.trim() ?? '';
    if (!name) throw new ValidationError('a label needs a name');
    const existing = await this.listLabels(projectId);
    if (existing.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      throw new ValidationError(`label "${name}" already exists`);
    }
    const label: WorkLabel = {
      id: this.deps.ids.next('lbl'),
      projectId,
      name,
      color: input.color || paletteColor(name),
    };
    await this.deps.repo.labels.save(label);
    return label;
  }

  async updateLabel(id: string, patch: { name?: string; color?: string }): Promise<WorkLabel> {
    const existing = await this.requireLabel(id);
    const name = patch.name !== undefined ? patch.name.trim() : existing.name;
    if (!name) throw new ValidationError('a label needs a name');
    // Same per-project uniqueness as createLabel (case-insensitive), excluding the label itself
    // so a case-only rename is not a duplicate.
    const siblings = await this.listLabels(existing.projectId);
    if (siblings.some((l) => l.id !== id && l.name.toLowerCase() === name.toLowerCase())) {
      throw new ValidationError(`label "${name}" already exists`);
    }
    const updated = { ...existing, name, color: patch.color ?? existing.color };
    await this.deps.repo.labels.save(updated);
    return updated;
  }

  async deleteLabel(id: string): Promise<void> {
    const label = await this.requireLabel(id);
    for (const item of await this.deps.repo.items.list()) {
      if (item.labelIds.includes(id)) {
        await this.deps.repo.items.save({
          ...item,
          labelIds: item.labelIds.filter((l) => l !== id),
        });
      }
    }
    await this.deps.repo.labels.delete(label.id);
  }

  // ------------------------------------------------------------------ cycles

  async listCycles(projectId: string): Promise<Cycle[]> {
    const cycles = (await this.deps.repo.cycles.list()).filter((c) => c.projectId === projectId);
    return cycles.sort(
      (a, b) =>
        (a.startDate ?? '9999').localeCompare(b.startDate ?? '9999') ||
        a.createdAt.localeCompare(b.createdAt),
    );
  }

  async createCycle(actorId: string, projectId: string, input: CycleInput): Promise<Cycle> {
    await this.requireProject(projectId);
    const cycle: Cycle = {
      id: this.deps.ids.next('cyc'),
      projectId,
      ...this.cycleFields(input),
      createdBy: actorId,
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.cycles.save(cycle);
    return cycle;
  }

  async updateCycle(id: string, input: CycleInput): Promise<Cycle> {
    const existing = await this.requireCycle(id);
    const updated: Cycle = { ...existing, ...this.cycleFields(input) };
    await this.deps.repo.cycles.save(updated);
    return updated;
  }

  async deleteCycle(id: string): Promise<void> {
    await this.requireCycle(id);
    for (const item of await this.deps.repo.items.list()) {
      if (item.cycleId === id) await this.deps.repo.items.save({ ...item, cycleId: null });
    }
    await this.deps.repo.cycles.delete(id);
  }

  private cycleFields(
    input: CycleInput,
  ): Pick<Cycle, 'name' | 'description' | 'startDate' | 'endDate'> {
    const name = input.name?.trim() ?? '';
    if (!name) throw new ValidationError('a cycle needs a name');
    assertIsoDate(input.startDate, 'startDate');
    assertIsoDate(input.endDate, 'endDate');
    const startDate = normDate(input.startDate);
    const endDate = normDate(input.endDate);
    if (startDate && endDate && endDate < startDate) {
      throw new ValidationError('cycle end date must be on or after its start date');
    }
    return { name, description: input.description?.trim() || undefined, startDate, endDate };
  }

  // ----------------------------------------------------------------- modules

  async listModules(projectId: string): Promise<WorkModule[]> {
    const modules = (await this.deps.repo.modules.list()).filter((m) => m.projectId === projectId);
    return modules.sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name),
    );
  }

  async createModule(actorId: string, projectId: string, input: ModuleInput): Promise<WorkModule> {
    await this.requireProject(projectId);
    const module: WorkModule = {
      id: this.deps.ids.next('mod'),
      projectId,
      ...this.moduleFields(input),
      createdBy: actorId,
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.modules.save(module);
    return module;
  }

  async updateModule(id: string, input: ModuleInput): Promise<WorkModule> {
    const existing = await this.requireModule(id);
    const updated: WorkModule = { ...existing, ...this.moduleFields(input) };
    await this.deps.repo.modules.save(updated);
    return updated;
  }

  async deleteModule(id: string): Promise<void> {
    await this.requireModule(id);
    for (const item of await this.deps.repo.items.list()) {
      if (item.moduleIds.includes(id)) {
        await this.deps.repo.items.save({
          ...item,
          moduleIds: item.moduleIds.filter((m) => m !== id),
        });
      }
    }
    await this.deps.repo.modules.delete(id);
  }

  private moduleFields(
    input: ModuleInput,
  ): Pick<WorkModule, 'name' | 'description' | 'status' | 'leadId' | 'startDate' | 'endDate'> {
    const name = input.name?.trim() ?? '';
    if (!name) throw new ValidationError('a module needs a name');
    const status = input.status ?? 'planned';
    if (!MODULE_STATUSES.includes(status))
      throw new ValidationError(`unknown module status "${status}"`);
    assertIsoDate(input.startDate, 'startDate');
    assertIsoDate(input.endDate, 'endDate');
    return {
      name,
      description: input.description?.trim() || undefined,
      status,
      leadId: input.leadId ?? null,
      startDate: normDate(input.startDate),
      endDate: normDate(input.endDate),
    };
  }

  // ------------------------------------------------------------------- items

  async createItem(actorId: string, projectId: string, input: CreateItemInput): Promise<WorkItem> {
    const project = await this.requireProject(projectId);
    const title = input.title?.trim() ?? '';
    if (!title) throw new ValidationError('a work item needs a title');
    const states = await this.listStates(projectId);
    const stateId = input.stateId ?? states.find((s) => s.isDefault)?.id ?? states[0]?.id;
    if (!stateId) throw new ValidationError('project has no states');
    await this.assertItemRefs(projectId, { ...input, stateId }, null);
    const now = this.deps.clock.now().toISOString();
    const state = states.find((s) => s.id === stateId);
    const item: WorkItem = {
      id: this.deps.ids.next('wit'),
      projectId,
      seq: project.nextSeq,
      title,
      description: input.description?.trim() || undefined,
      stateId,
      priority: this.checkPriority(input.priority ?? 'none'),
      assigneeIds: dedupe(input.assigneeIds ?? []),
      labelIds: dedupe(input.labelIds ?? []),
      startDate: normDate(input.startDate),
      dueDate: normDate(input.dueDate),
      parentId: input.parentId ?? null,
      cycleId: input.cycleId ?? null,
      moduleIds: dedupe(input.moduleIds ?? []),
      relations: [],
      links: [],
      estimate: input.estimate ?? null,
      createdBy: actorId,
      createdAt: now,
      updatedAt: now,
      completedAt: state?.group === 'completed' ? now : null,
    };
    assertIsoDate(item.startDate, 'startDate');
    assertIsoDate(item.dueDate, 'dueDate');
    await this.deps.repo.projects.save({ ...project, nextSeq: project.nextSeq + 1 });
    await this.deps.repo.items.save(item);
    await this.log(actorId, item, [{ field: 'created', from: null, to: title }]);
    return item;
  }

  async updateItem(actorId: string, id: string, patch: UpdateItemPatch): Promise<WorkItem> {
    const existing = await this.requireItem(id);
    const title = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!title) throw new ValidationError('a work item needs a title');
    assertIsoDate(patch.startDate, 'startDate');
    assertIsoDate(patch.dueDate, 'dueDate');
    await this.assertItemRefs(existing.projectId, patch, existing.id);
    const now = this.deps.clock.now().toISOString();
    const states = await this.listStates(existing.projectId);
    const nextStateId = patch.stateId ?? existing.stateId;
    const nextState = states.find((s) => s.id === nextStateId);
    const wasCompleted = Boolean(existing.completedAt);
    const isCompleted = nextState?.group === 'completed';
    const updated: WorkItem = {
      ...existing,
      title,
      description: patch.description !== undefined ? patch.description : existing.description,
      stateId: nextStateId,
      priority:
        patch.priority !== undefined ? this.checkPriority(patch.priority) : existing.priority,
      assigneeIds:
        patch.assigneeIds !== undefined ? dedupe(patch.assigneeIds) : existing.assigneeIds,
      labelIds: patch.labelIds !== undefined ? dedupe(patch.labelIds) : existing.labelIds,
      startDate: patch.startDate !== undefined ? normDate(patch.startDate) : existing.startDate,
      dueDate: patch.dueDate !== undefined ? normDate(patch.dueDate) : existing.dueDate,
      parentId: patch.parentId !== undefined ? patch.parentId : existing.parentId,
      cycleId: patch.cycleId !== undefined ? patch.cycleId : existing.cycleId,
      moduleIds: patch.moduleIds !== undefined ? dedupe(patch.moduleIds) : existing.moduleIds,
      estimate: patch.estimate !== undefined ? patch.estimate : existing.estimate,
      updatedAt: now,
      completedAt: isCompleted ? (wasCompleted ? existing.completedAt : now) : null,
    };
    await this.deps.repo.items.save(updated);
    await this.log(actorId, updated, await this.itemChanges(existing, updated));
    return updated;
  }

  /** Children re-attach to the deleted item's parent; relations on other items are cleaned up. */
  async deleteItem(id: string): Promise<void> {
    const item = await this.requireItem(id);
    for (const child of await this.listChildren(id)) {
      await this.deps.repo.items.save({ ...child, parentId: item.parentId ?? null });
    }
    await this.purgeItemRecords(id);
    await this.deps.repo.items.delete(id);
  }

  async archiveItem(actorId: string, id: string): Promise<WorkItem> {
    const item = await this.requireItem(id);
    const updated = { ...item, archivedAt: this.deps.clock.now().toISOString() };
    await this.deps.repo.items.save(updated);
    await this.log(actorId, updated, [{ field: 'archived', from: null, to: 'archived' }]);
    return updated;
  }

  async restoreItem(actorId: string, id: string): Promise<WorkItem> {
    const item = await this.requireItem(id);
    const updated = { ...item, archivedAt: null };
    await this.deps.repo.items.save(updated);
    await this.log(actorId, updated, [{ field: 'archived', from: 'archived', to: null }]);
    return updated;
  }

  async listItems(
    projectId: string,
    opts: { includeArchived?: boolean } = {},
  ): Promise<WorkItem[]> {
    const items = (await this.deps.repo.items.list()).filter((i) => i.projectId === projectId);
    const live = opts.includeArchived ? items : items.filter((i) => !i.archivedAt);
    return live.sort((a, b) => a.seq - b.seq);
  }

  async getItem(id: string): Promise<WorkItem> {
    return this.requireItem(id);
  }

  async listChildren(id: string): Promise<WorkItem[]> {
    const items = await this.deps.repo.items.list();
    return items.filter((i) => i.parentId === id && !i.archivedAt).sort((a, b) => a.seq - b.seq);
  }

  /** Live items assigned to the user across all live projects (My Work). */
  async listAssignedItems(userId: string): Promise<WorkItem[]> {
    return this.listUserItems((i) => i.assigneeIds.includes(userId));
  }

  /** Live items the user created across all live projects. */
  async listCreatedItems(userId: string): Promise<WorkItem[]> {
    return this.listUserItems((i) => i.createdBy === userId);
  }

  private async listUserItems(match: (item: WorkItem) => boolean): Promise<WorkItem[]> {
    const liveProjects = new Set((await this.listProjects()).map((p) => p.id));
    const items = await this.deps.repo.items.list();
    return items
      .filter((i) => !i.archivedAt && liveProjects.has(i.projectId) && match(i))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
  }

  /** Item key like "WEB-42" (resolves the project identifier). */
  async keyOf(item: WorkItem): Promise<string> {
    const project = await this.requireProject(item.projectId);
    return itemKey(project, item.seq);
  }

  // --------------------------------------------------------------- relations

  async addRelation(
    actorId: string,
    id: string,
    type: RelationType,
    otherId: string,
  ): Promise<WorkItem> {
    if (id === otherId) throw new ValidationError('an item cannot relate to itself');
    const item = await this.requireItem(id);
    const other = await this.requireItem(otherId);
    if (item.relations.some((r) => r.type === type && r.itemId === otherId)) return item;
    const updated: WorkItem = {
      ...item,
      relations: [...item.relations, { type, itemId: otherId }],
    };
    const mirror = inverseRelation(type);
    const mirrored: WorkItem = other.relations.some((r) => r.type === mirror && r.itemId === id)
      ? other
      : { ...other, relations: [...other.relations, { type: mirror, itemId: id }] };
    await this.deps.repo.items.save(updated);
    await this.deps.repo.items.save(mirrored);
    await this.log(actorId, updated, [
      { field: 'relation', from: null, to: `${type} ${await this.keyOf(other)}` },
    ]);
    return updated;
  }

  async removeRelation(
    actorId: string,
    id: string,
    type: RelationType,
    otherId: string,
  ): Promise<WorkItem> {
    const item = await this.requireItem(id);
    const other = await this.deps.repo.items.get(otherId);
    const updated: WorkItem = {
      ...item,
      relations: item.relations.filter((r) => !(r.type === type && r.itemId === otherId)),
    };
    await this.deps.repo.items.save(updated);
    if (other) {
      const mirror = inverseRelation(type);
      await this.deps.repo.items.save({
        ...other,
        relations: other.relations.filter((r) => !(r.type === mirror && r.itemId === id)),
      });
      await this.log(actorId, updated, [
        { field: 'relation', from: `${type} ${await this.keyOf(other)}`, to: null },
      ]);
    }
    return updated;
  }

  // ------------------------------------------------------------------- links

  async addLink(
    actorId: string,
    id: string,
    input: { url: string; title?: string },
  ): Promise<WorkItem> {
    const item = await this.requireItem(id);
    const url = input.url?.trim() ?? '';
    if (!/^https?:\/\//i.test(url)) throw new ValidationError('a link needs an http(s) URL');
    const link = { id: this.deps.ids.next('lnk'), url, title: input.title?.trim() || undefined };
    const updated = { ...item, links: [...item.links, link] };
    await this.deps.repo.items.save(updated);
    await this.log(actorId, updated, [{ field: 'link', from: null, to: url }]);
    return updated;
  }

  async removeLink(actorId: string, id: string, linkId: string): Promise<WorkItem> {
    const item = await this.requireItem(id);
    const link = item.links.find((l) => l.id === linkId);
    const updated = { ...item, links: item.links.filter((l) => l.id !== linkId) };
    await this.deps.repo.items.save(updated);
    if (link) await this.log(actorId, updated, [{ field: 'link', from: link.url, to: null }]);
    return updated;
  }

  // ---------------------------------------------------------------- comments

  async addComment(actorId: string, itemId: string, body: string): Promise<WorkComment> {
    await this.requireItem(itemId);
    const text = body?.trim() ?? '';
    if (!text) throw new ValidationError('a comment needs some text');
    const item = await this.requireItem(itemId);
    const comment: WorkComment = {
      id: this.deps.ids.next('cmt'),
      itemId: item.id,
      authorId: actorId,
      body: text,
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.comments.save(comment);
    return comment;
  }

  async editComment(actorId: string, commentId: string, body: string): Promise<WorkComment> {
    const comment = await this.requireComment(commentId);
    if (comment.authorId !== actorId)
      throw new ValidationError('only the author can edit a comment');
    const text = body?.trim() ?? '';
    if (!text) throw new ValidationError('a comment needs some text');
    const updated: WorkComment = {
      ...comment,
      body: text,
      editedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.comments.save(updated);
    return updated;
  }

  async deleteComment(actorId: string, commentId: string): Promise<void> {
    const comment = await this.requireComment(commentId);
    if (comment.authorId !== actorId)
      throw new ValidationError('only the author can delete a comment');
    await this.deps.repo.comments.delete(commentId);
  }

  async listComments(itemId: string): Promise<WorkComment[]> {
    const comments = (await this.deps.repo.comments.list()).filter((c) => c.itemId === itemId);
    return comments.sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
  }

  async listActivity(itemId: string): Promise<WorkActivity[]> {
    const entries = (await this.deps.repo.activity.list()).filter((a) => a.itemId === itemId);
    return entries.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  }

  // ----------------------------------------------------------------- private

  private async requireProject(id: string): Promise<Project> {
    const project = await this.deps.repo.projects.get(id);
    if (!project) throw new NotFoundError(`project ${id} not found`);
    return project;
  }

  private async requireState(id: string): Promise<WorkState> {
    const state = await this.deps.repo.states.get(id);
    if (!state) throw new NotFoundError(`state ${id} not found`);
    return state;
  }

  private async requireLabel(id: string): Promise<WorkLabel> {
    const label = await this.deps.repo.labels.get(id);
    if (!label) throw new NotFoundError(`label ${id} not found`);
    return label;
  }

  private async requireCycle(id: string): Promise<Cycle> {
    const cycle = await this.deps.repo.cycles.get(id);
    if (!cycle) throw new NotFoundError(`cycle ${id} not found`);
    return cycle;
  }

  private async requireModule(id: string): Promise<WorkModule> {
    const module = await this.deps.repo.modules.get(id);
    if (!module) throw new NotFoundError(`module ${id} not found`);
    return module;
  }

  private async requireItem(id: string): Promise<WorkItem> {
    const item = await this.deps.repo.items.get(id);
    if (!item) throw new NotFoundError(`work item ${id} not found`);
    return item;
  }

  private async requireComment(id: string): Promise<WorkComment> {
    const comment = await this.deps.repo.comments.get(id);
    if (!comment) throw new NotFoundError(`comment ${id} not found`);
    return comment;
  }

  private checkPriority(priority: Priority): Priority {
    if (!PRIORITIES.includes(priority)) throw new ValidationError(`unknown priority "${priority}"`);
    return priority;
  }

  private async assertIdentifierFree(identifier: string): Promise<void> {
    const all = await this.deps.repo.projects.list();
    if (all.some((p) => p.identifier === identifier)) {
      throw new ValidationError(`identifier "${identifier}" is already in use`);
    }
  }

  /** Validate every cross-aggregate reference in a create/update payload. */
  private async assertItemRefs(
    projectId: string,
    patch: UpdateItemPatch,
    selfId: string | null,
  ): Promise<void> {
    if (patch.stateId !== undefined) {
      const state = await this.requireState(patch.stateId!);
      if (state.projectId !== projectId)
        throw new ValidationError('state belongs to another project');
    }
    for (const labelId of patch.labelIds ?? []) {
      const label = await this.requireLabel(labelId);
      if (label.projectId !== projectId)
        throw new ValidationError('label belongs to another project');
    }
    if (patch.cycleId != null) {
      const cycle = await this.requireCycle(patch.cycleId);
      if (cycle.projectId !== projectId)
        throw new ValidationError('cycle belongs to another project');
    }
    for (const moduleId of patch.moduleIds ?? []) {
      const module = await this.requireModule(moduleId);
      if (module.projectId !== projectId)
        throw new ValidationError('module belongs to another project');
    }
    if (patch.parentId != null) {
      const parent = await this.requireItem(patch.parentId);
      if (parent.projectId !== projectId)
        throw new ValidationError('parent belongs to another project');
      if (selfId) await this.assertNoParentCycle(selfId, patch.parentId);
    }
  }

  /** Walking up from `parentId` must never reach `selfId` (no parent loops). */
  private async assertNoParentCycle(selfId: string, parentId: string): Promise<void> {
    let cursor: string | null = parentId;
    const seen = new Set<string>();
    while (cursor) {
      if (cursor === selfId) throw new ValidationError('an item cannot be its own ancestor');
      if (seen.has(cursor)) return;
      seen.add(cursor);
      const parent = await this.deps.repo.items.get(cursor);
      cursor = parent?.parentId ?? null;
    }
  }

  /** Resolve display names and produce the activity entries for an item update. */
  private async itemChanges(before: WorkItem, after: WorkItem): Promise<FieldChange[]> {
    const changes: FieldChange[] = [];
    const push = (c: FieldChange | null) => {
      if (c) changes.push(c);
    };
    push(diffScalar('title', before.title, after.title));
    if ((before.description ?? '') !== (after.description ?? '')) {
      changes.push({ field: 'description', from: null, to: 'updated' });
    }
    if (before.stateId !== after.stateId) {
      changes.push({
        field: 'state',
        from: (await this.deps.repo.states.get(before.stateId))?.name ?? null,
        to: (await this.deps.repo.states.get(after.stateId))?.name ?? null,
      });
    }
    push(diffScalar('priority', before.priority, after.priority));
    push(diffScalar('start date', before.startDate, after.startDate));
    push(diffScalar('due date', before.dueDate, after.dueDate));
    push(
      diffScalar(
        'estimate',
        before.estimate != null ? String(before.estimate) : null,
        after.estimate != null ? String(after.estimate) : null,
      ),
    );
    changes.push(...diffList('assignee', before.assigneeIds, after.assigneeIds, (id) => id));
    const labelName = async (id: string) => (await this.deps.repo.labels.get(id))?.name ?? id;
    for (const c of diffList('label', before.labelIds, after.labelIds, (id) => id)) {
      changes.push({
        ...c,
        from: c.from ? await labelName(c.from) : c.from,
        to: c.to ? await labelName(c.to) : c.to,
      });
    }
    if ((before.cycleId ?? null) !== (after.cycleId ?? null)) {
      changes.push({
        field: 'cycle',
        from: before.cycleId
          ? ((await this.deps.repo.cycles.get(before.cycleId))?.name ?? null)
          : null,
        to: after.cycleId ? ((await this.deps.repo.cycles.get(after.cycleId))?.name ?? null) : null,
      });
    }
    const moduleName = async (id: string) => (await this.deps.repo.modules.get(id))?.name ?? id;
    for (const c of diffList('module', before.moduleIds, after.moduleIds, (id) => id)) {
      changes.push({
        ...c,
        from: c.from ? await moduleName(c.from) : c.from,
        to: c.to ? await moduleName(c.to) : c.to,
      });
    }
    if ((before.parentId ?? null) !== (after.parentId ?? null)) {
      const parentKey = async (id: string | null | undefined) => {
        if (!id) return null;
        const parent = await this.deps.repo.items.get(id);
        return parent ? await this.keyOf(parent) : null;
      };
      changes.push({
        field: 'parent',
        from: await parentKey(before.parentId),
        to: await parentKey(after.parentId),
      });
    }
    return changes;
  }

  private async log(actorId: string, item: WorkItem, changes: FieldChange[]): Promise<void> {
    const at = this.deps.clock.now().toISOString();
    for (const change of changes) {
      await this.deps.repo.activity.save({
        id: this.deps.ids.next('act'),
        itemId: item.id,
        projectId: item.projectId,
        actorId,
        at,
        field: change.field,
        from: change.from ?? null,
        to: change.to ?? null,
      });
    }
  }

  /** Delete the comments, activity and inbound relations that reference one item. */
  private async purgeItemRecords(id: string): Promise<void> {
    const r = this.deps.repo;
    for (const c of (await r.comments.list()).filter((c) => c.itemId === id)) {
      await r.comments.delete(c.id);
    }
    for (const a of (await r.activity.list()).filter((a) => a.itemId === id)) {
      await r.activity.delete(a.id);
    }
    for (const other of await r.items.list()) {
      if (other.id !== id && other.relations.some((rel) => rel.itemId === id)) {
        await r.items.save({
          ...other,
          relations: other.relations.filter((rel) => rel.itemId !== id),
        });
      }
    }
  }
}

/** Small deterministic hash for palette picks. */
function hashCode(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return hash;
}
