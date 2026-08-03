'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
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
import { Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { progressOf, shortDate, type CycleVM } from '../../../work-lib';
import { createCycleAction, deleteCycleAction, updateCycleAction } from '../../../work-actions';
import { useWork } from '../../../components/work-context';

/** Cycle cards with progress + a create/edit dialog. */
export function CyclesClient() {
  const { project, cycles, items, states, refresh } = useWork();
  const [editing, setEditing] = useState<CycleVM | 'new' | null>(null);
  const [pending, startTransition] = useTransition();

  const remove = (cycleId: string) =>
    startTransition(async () => {
      await deleteCycleAction(cycleId);
      refresh();
    });

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-serif text-xl">Cycles</h2>
          <p className="text-sm text-muted-foreground">
            Time-boxed iterations — like sprints — for {project.name}.
          </p>
        </div>
        <Button size="sm" className="h-8 gap-1.5" onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden="true" />
          New cycle
        </Button>
      </div>

      {cycles.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card/50 p-12 text-center">
          <Target className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            No cycles yet. Create one to time-box upcoming work.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {cycles.map((cycle) => {
            const cycleItems = items.filter((i) => i.cycleId === cycle.id);
            const progress = progressOf(cycleItems, states);
            return (
              <div
                key={cycle.id}
                className="rounded-2xl border border-border bg-card p-4 shadow-soft transition-shadow hover:shadow-card"
              >
                <div className="flex items-start gap-3">
                  <Target className="mt-0.5 size-4 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/mail/tasks/projects/${project.id}?view=list&group=state${cycleItems.length ? '' : ''}`}
                      className="flex items-baseline gap-2"
                    >
                      <span className="truncate font-medium hover:underline">{cycle.name}</span>
                      {cycle.active && (
                        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600">
                          Active
                        </span>
                      )}
                    </Link>
                    {cycle.description && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{cycle.description}</p>
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {shortDate(cycle.startDate) ?? 'No start'} → {shortDate(cycle.endDate) ?? 'No end'}
                      {' · '}
                      {cycleItems.length} item{cycleItems.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edit ${cycle.name}`}
                    onClick={() => setEditing(cycle)}
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${cycle.name}`}
                    disabled={pending}
                    onClick={() => remove(cycle.id)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <Progress value={progress.pct} className="h-1.5 flex-1" />
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {progress.pct}% · {progress.completed}/{progress.total} done
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <CycleDialog
          cycle={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function CycleDialog({ cycle, onClose }: { cycle: CycleVM | null; onClose: () => void }) {
  const { project, refresh } = useWork();
  const [name, setName] = useState(cycle?.name ?? '');
  const [description, setDescription] = useState(cycle?.description ?? '');
  const [startDate, setStartDate] = useState(cycle?.startDate ?? '');
  const [endDate, setEndDate] = useState(cycle?.endDate ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      const input = {
        name,
        description: description || undefined,
        startDate: startDate || null,
        endDate: endDate || null,
      };
      const result = cycle
        ? await updateCycleAction(cycle.id, input)
        : await createCycleAction(project.id, input);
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
          <DialogTitle>{cycle ? 'Edit cycle' : 'New cycle'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Sprint 3"
            aria-label="Cycle name"
          />
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Goal for this cycle (optional)"
            aria-label="Cycle description"
          />
          <div className="grid grid-cols-2 gap-3">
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
              End date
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
            {cycle ? 'Save' : 'Create cycle'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
