'use client';

import { useState, useTransition } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Progress,
  Textarea,
} from '@email-platform/ui';
import { Boxes, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  MODULE_STATUS_COLOR,
  MODULE_STATUS_LABEL,
  progressOf,
  shortDate,
  type ModuleStatus,
  type ModuleVM,
} from '../../../work-lib';
import { createModuleAction, deleteModuleAction, updateModuleAction } from '../../../work-actions';
import { useWork } from '../../../components/work-context';
import { MemberAvatar } from '../../../components/atoms';

const STATUSES: ModuleStatus[] = ['planned', 'in_progress', 'paused', 'completed', 'cancelled'];

/** Module cards with status pill, lead, window and progress + create/edit dialog. */
export function ModulesClient() {
  const { project, modules, items, states, members, refresh } = useWork();
  const [editing, setEditing] = useState<ModuleVM | 'new' | null>(null);
  const [pending, startTransition] = useTransition();

  const remove = (moduleId: string) =>
    startTransition(async () => {
      await deleteModuleAction(moduleId);
      refresh();
    });

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-serif text-xl">Modules</h2>
          <p className="text-sm text-muted-foreground">
            Feature-scoped groups of work in {project.name}.
          </p>
        </div>
        <Button size="sm" className="h-8 gap-1.5" onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden="true" />
          New module
        </Button>
      </div>

      {modules.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card/50 p-12 text-center">
          <Boxes className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            No modules yet. Group related work into a module to track it as one deliverable.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {modules.map((module) => {
            const moduleItems = items.filter((i) => i.moduleIds.includes(module.id));
            const progress = progressOf(moduleItems, states);
            return (
              <div
                key={module.id}
                className="rounded-2xl border border-border bg-card p-4 shadow-soft transition-shadow hover:shadow-card"
              >
                <div className="flex items-start gap-2">
                  <span
                    className="mt-1 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium text-white"
                    style={{ backgroundColor: MODULE_STATUS_COLOR[module.status] }}
                  >
                    {MODULE_STATUS_LABEL[module.status]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{module.name}</p>
                    {module.description && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                        {module.description}
                      </p>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edit ${module.name}`}
                    onClick={() => setEditing(module)}
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${module.name}`}
                    disabled={pending}
                    onClick={() => remove(module.id)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
                <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  {module.leadId && <MemberAvatar id={module.leadId} members={members} size="sm" />}
                  {(module.startDate || module.endDate) && (
                    <span>
                      {shortDate(module.startDate) ?? '…'} → {shortDate(module.endDate) ?? '…'}
                    </span>
                  )}
                  <span className="ml-auto">
                    {moduleItems.length} item{moduleItems.length === 1 ? '' : 's'}
                  </span>
                </p>
                <div className="mt-2 flex items-center gap-3">
                  <Progress value={progress.pct} className="h-1.5 flex-1" />
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {progress.pct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <ModuleDialog
          module={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ModuleDialog({ module, onClose }: { module: ModuleVM | null; onClose: () => void }) {
  const { project, members, refresh } = useWork();
  const [name, setName] = useState(module?.name ?? '');
  const [description, setDescription] = useState(module?.description ?? '');
  const [status, setStatus] = useState<ModuleStatus>(module?.status ?? 'planned');
  const [leadId, setLeadId] = useState(module?.leadId ?? '');
  const [startDate, setStartDate] = useState(module?.startDate ?? '');
  const [endDate, setEndDate] = useState(module?.endDate ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      const input = {
        name,
        description: description || undefined,
        status,
        leadId: leadId || null,
        startDate: startDate || null,
        endDate: endDate || null,
      };
      const result = module
        ? await updateModuleAction(module.id, input)
        : await createModuleAction(project.id, input);
      if (result.ok) {
        refresh();
        onClose();
      } else {
        setError(result.message ?? 'Something went wrong.');
      }
    });

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{module ? 'Edit module' : 'New module'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Checkout"
            aria-label="Module name"
          />
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="What does this module cover? (optional)"
            aria-label="Module description"
          />
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs text-muted-foreground">
              Status
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                value={status}
                onChange={(e) => setStatus(e.target.value as ModuleStatus)}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {MODULE_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Lead
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                value={leadId}
                onChange={(e) => setLeadId(e.target.value)}
              >
                <option value="">No lead</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Start date
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1"
              />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Target date
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1"
              />
            </label>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending || !name.trim()}>
            {module ? 'Save' : 'Create module'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
