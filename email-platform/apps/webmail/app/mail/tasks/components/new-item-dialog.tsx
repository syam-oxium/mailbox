'use client';

import { useState, useTransition } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
} from '@email-platform/ui';
import { Plus } from 'lucide-react';
import { PRIORITY_LABEL, PRIORITIES, type CreateItemInput, type Priority } from '../work-lib';
import { createItemAction } from '../work-actions';
import { useWork } from './work-context';

/**
 * "New item" dialog with the full property set (state, priority, assignees, labels, dates,
 * cycle, module, estimate) for deliberate creation — quick-adds cover the fast path.
 */
export function NewItemButton() {
  const { project, states, labels, members, cycles, modules, refresh } = useWork();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<CreateItemInput>({});

  const set = (patch: CreateItemInput) => setDraft((d) => ({ ...d, ...patch }));
  const toggleId = (list: string[] | undefined, id: string): string[] =>
    (list ?? []).includes(id) ? (list ?? []).filter((x) => x !== id) : [...(list ?? []), id];

  const submit = () => {
    if (!draft.title?.trim()) {
      setError('Enter a title.');
      return;
    }
    startTransition(async () => {
      const result = await createItemAction(project.id, draft);
      if (result.ok) {
        setOpen(false);
        setDraft({});
        setError(null);
        refresh();
      } else {
        setError(result.message ?? 'Something went wrong.');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" className="h-8 gap-1.5" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden="true" />
        New item
      </Button>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>New work item</DialogTitle>
          <DialogDescription>
            Create an item in {project.name} ({project.identifier}).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            autoFocus
            placeholder="Title"
            value={draft.title ?? ''}
            onChange={(e) => set({ title: e.target.value })}
            aria-label="Title"
          />
          <Textarea
            placeholder="Description (optional)"
            rows={3}
            value={draft.description ?? ''}
            onChange={(e) => set({ description: e.target.value })}
            aria-label="Description"
          />
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs text-muted-foreground">
              State
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                value={draft.stateId ?? states.find((s) => s.isDefault)?.id ?? ''}
                onChange={(e) => set({ stateId: e.target.value })}
              >
                {states.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Priority
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                value={draft.priority ?? 'none'}
                onChange={(e) => set({ priority: e.target.value as Priority })}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Start date
              <Input
                type="date"
                className="mt-1 h-9"
                value={draft.startDate ?? ''}
                onChange={(e) => set({ startDate: e.target.value || null })}
              />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Due date
              <Input
                type="date"
                className="mt-1 h-9"
                value={draft.dueDate ?? ''}
                onChange={(e) => set({ dueDate: e.target.value || null })}
              />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Cycle
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                value={draft.cycleId ?? ''}
                onChange={(e) => set({ cycleId: e.target.value || null })}
              >
                <option value="">No cycle</option>
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Estimate
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                value={draft.estimate ?? ''}
                onChange={(e) =>
                  set({ estimate: e.target.value === '' ? null : Number(e.target.value) })
                }
              >
                <option value="">None</option>
                {[1, 2, 3, 5, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} pt
                  </option>
                ))}
              </select>
            </label>
          </div>

          <FieldChips
            label="Assignees"
            options={members.map((m) => ({ id: m.id, name: m.name }))}
            selected={draft.assigneeIds ?? []}
            onToggle={(id) => set({ assigneeIds: toggleId(draft.assigneeIds, id) })}
          />
          <FieldChips
            label="Labels"
            options={labels.map((l) => ({ id: l.id, name: l.name, color: l.color }))}
            selected={draft.labelIds ?? []}
            onToggle={(id) => set({ labelIds: toggleId(draft.labelIds, id) })}
          />
          <FieldChips
            label="Modules"
            options={modules.map((m) => ({ id: m.id, name: m.name }))}
            selected={draft.moduleIds ?? []}
            onToggle={(id) => set({ moduleIds: toggleId(draft.moduleIds, id) })}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending}>
            Create item
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FieldChips({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string;
  options: Array<{ id: string; name: string; color?: string }>;
  selected: string[];
  onToggle: (id: string) => void;
}) {
  if (options.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = selected.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => onToggle(opt.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                active
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border text-muted-foreground hover:bg-accent'
              }`}
            >
              {opt.color && (
                <span className="size-2 rounded-full" style={{ backgroundColor: opt.color }} />
              )}
              {opt.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
