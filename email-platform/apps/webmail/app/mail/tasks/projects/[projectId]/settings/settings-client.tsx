'use client';

import { useState, useTransition } from 'react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Separator,
  Textarea,
} from '@email-platform/ui';
import { Check, Plus, Star, Trash2 } from 'lucide-react';
import { STATE_GROUP_LABEL, STATE_GROUPS, type StateGroup } from '../../../work-lib';
import {
  archiveProjectAction,
  createLabelAction,
  createStateAction,
  deleteLabelAction,
  deleteProjectAction,
  deleteStateAction,
  setDefaultStateAction,
  updateLabelAction,
  updateProjectAction,
  updateStateAction,
} from '../../../work-actions';
import { useWork } from '../../../components/work-context';
import { MemberAvatar, StateDot } from '../../../components/atoms';

/** All project administration in one scrollable page of cards. */
export function SettingsClient() {
  const { project } = useWork();
  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-10">
      <GeneralCard key={project.id + project.name + project.identifier} />
      <StatesCard />
      <LabelsCard />
      <MembersCard />
      <DangerCard />
    </div>
  );
}

function GeneralCard() {
  const { project, refresh } = useWork();
  const [name, setName] = useState(project.name);
  const [identifier, setIdentifier] = useState(project.identifier);
  const [description, setDescription] = useState(project.description ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const result = await updateProjectAction(project.id, {
        name,
        identifier,
        description,
      });
      setMessage(result.message ?? null);
      if (result.ok) refresh();
    });

  return (
    <Card className="rounded-2xl shadow-soft">
      <CardHeader>
        <CardTitle className="text-base">General</CardTitle>
        <CardDescription>Name, identifier and description.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <label className="space-y-1 text-xs text-muted-foreground">
            Name
            <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1" />
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            Identifier
            <Input
              value={identifier}
              maxLength={6}
              onChange={(e) => setIdentifier(e.target.value.toUpperCase())}
              className="mt-1 font-mono"
            />
          </label>
        </div>
        <label className="block space-y-1 text-xs text-muted-foreground">
          Description
          <Textarea
            value={description}
            rows={2}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1"
          />
        </label>
        <div className="flex items-center gap-3">
          <Button size="sm" onClick={save} disabled={pending}>
            Save changes
          </Button>
          {message && <p className="text-xs text-muted-foreground">{message}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function StatesCard() {
  const { states, project, refresh } = useWork();
  const [addingGroup, setAddingGroup] = useState<StateGroup | null>(null);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    startTransition(async () => {
      const result = await fn();
      setError(result.ok ? null : (result.message ?? 'Something went wrong.'));
      if (result.ok) refresh();
    });

  return (
    <Card className="rounded-2xl shadow-soft">
      <CardHeader>
        <CardTitle className="text-base">Workflow states</CardTitle>
        <CardDescription>
          Items flow through these states; each belongs to a fixed group that drives progress.
          The starred state is the default for new items.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {STATE_GROUPS.map((group) => (
          <div key={group}>
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {STATE_GROUP_LABEL[group]}
            </p>
            <div className="space-y-1.5">
              {states
                .filter((s) => s.group === group)
                .map((state) => (
                  <StateRow
                    key={state.id}
                    stateId={state.id}
                    name={state.name}
                    color={state.color}
                    group={state.group}
                    isDefault={state.isDefault}
                    onRun={run}
                    disabled={pending}
                  />
                ))}
              {addingGroup === group ? (
                <div className="flex items-center gap-2">
                  <Input
                    autoFocus
                    value={newName}
                    placeholder="State name…"
                    className="h-8 text-sm"
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newName.trim()) {
                        run(() => createStateAction(project.id, { name: newName.trim(), group }));
                        setNewName('');
                        setAddingGroup(null);
                      }
                      if (e.key === 'Escape') setAddingGroup(null);
                    }}
                    aria-label={`New ${group} state name`}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingGroup(group)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <Plus className="size-3" aria-hidden="true" />
                  Add state
                </button>
              )}
            </div>
          </div>
        ))}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

function StateRow({
  stateId,
  name,
  color,
  group,
  isDefault,
  onRun,
  disabled,
}: {
  stateId: string;
  name: string;
  color: string;
  group: StateGroup;
  isDefault: boolean;
  onRun: (fn: () => Promise<{ ok: boolean; message?: string }>) => void;
  disabled: boolean;
}) {
  const [editName, setEditName] = useState(name);
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5">
      <StateDot group={group} color={color} />
      <Input
        value={editName}
        onChange={(e) => setEditName(e.target.value)}
        onBlur={() => {
          if (editName.trim() && editName !== name) {
            onRun(() => updateStateAction(stateId, { name: editName.trim() }));
          }
        }}
        className="h-7 flex-1 border-none px-1 text-sm shadow-none focus-visible:ring-1"
        aria-label={`Rename state ${name}`}
      />
      <input
        type="color"
        value={color}
        onChange={(e) => onRun(() => updateStateAction(stateId, { color: e.target.value }))}
        className="size-6 cursor-pointer rounded border-none bg-transparent"
        aria-label={`Color for ${name}`}
      />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={isDefault ? `${name} is the default state` : `Make ${name} the default state`}
        disabled={disabled || isDefault}
        onClick={() => onRun(() => setDefaultStateAction(stateId))}
        className={isDefault ? 'text-amber-500' : 'text-muted-foreground'}
      >
        <Star className="size-3.5" fill={isDefault ? 'currentColor' : 'none'} aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete state ${name}`}
        disabled={disabled || isDefault}
        onClick={() => onRun(() => deleteStateAction(stateId))}
        className="text-muted-foreground hover:text-destructive"
      >
        <Trash2 className="size-3.5" aria-hidden="true" />
      </Button>
    </div>
  );
}

function LabelsCard() {
  const { labels, project, refresh } = useWork();
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    startTransition(async () => {
      const result = await fn();
      setError(result.ok ? null : (result.message ?? 'Something went wrong.'));
      if (result.ok) refresh();
    });

  return (
    <Card className="rounded-2xl shadow-soft">
      <CardHeader>
        <CardTitle className="text-base">Labels</CardTitle>
        <CardDescription>Colored tags for classifying work items.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {labels.map((label) => (
          <div
            key={label.id}
            className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5"
          >
            <input
              type="color"
              value={label.color}
              onChange={(e) => run(() => updateLabelAction(label.id, { color: e.target.value }))}
              className="size-6 cursor-pointer rounded border-none bg-transparent"
              aria-label={`Color for ${label.name}`}
            />
            <span className="flex-1 text-sm">{label.name}</span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete label ${label.name}`}
              onClick={() => run(() => deleteLabelAction(label.id))}
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <Input
            value={newName}
            placeholder="New label…"
            className="h-8 text-sm"
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newName.trim()) {
                run(() => createLabelAction(project.id, { name: newName.trim() }));
                setNewName('');
              }
            }}
            aria-label="New label name"
          />
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            disabled={!newName.trim()}
            onClick={() => {
              run(() => createLabelAction(project.id, { name: newName.trim() }));
              setNewName('');
            }}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            Add
          </Button>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

function MembersCard() {
  const { project, members, refresh } = useWork();
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const setMembers = (memberIds: string[]) =>
    startTransition(async () => {
      const result = await updateProjectAction(project.id, { memberIds });
      setError(result.ok ? null : (result.message ?? 'Something went wrong.'));
      if (result.ok) refresh();
    });

  const nonMembers = members.filter((m) => !project.memberIds.includes(m.id));

  return (
    <Card className="rounded-2xl shadow-soft">
      <CardHeader>
        <CardTitle className="text-base">Members</CardTitle>
        <CardDescription>Who shows up in assignee pickers for this project.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {project.memberIds.map((id) => {
          const member = members.find((m) => m.id === id);
          return (
            <div
              key={id}
              className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-2.5 py-1.5"
            >
              <MemberAvatar id={id} members={members} />
              <span className="flex-1 text-sm">{member?.name ?? id}</span>
              {project.leadId === id && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">
                  Lead
                </span>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${member?.name ?? id}`}
                onClick={() => setMembers(project.memberIds.filter((m) => m !== id))}
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          );
        })}
        {nonMembers.length > 0 && (
          <>
            <Separator className="my-2" />
            <p className="text-xs text-muted-foreground">Add from workspace</p>
            {nonMembers.map((m) => (
              <div key={m.id} className="flex items-center gap-2.5 px-2.5 py-1">
                <MemberAvatar id={m.id} members={members} />
                <span className="flex-1 text-sm text-muted-foreground">{m.name}</span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => setMembers([...project.memberIds, m.id])}
                >
                  <Check className="size-3" aria-hidden="true" />
                  Add
                </Button>
              </div>
            ))}
          </>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

function DangerCard() {
  const { project } = useWork();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <Card className="rounded-2xl border-destructive/40 shadow-soft">
      <CardHeader>
        <CardTitle className="text-base text-destructive">Danger zone</CardTitle>
        <CardDescription>
          Archiving hides the project from lists (restorable). Deleting removes the project and
          every work item permanently.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => startTransition(() => archiveProjectAction(project.id))}
        >
          Archive project
        </Button>
        {confirming ? (
          <>
            <span className="text-sm text-destructive">Delete “{project.name}” forever?</span>
            <Button
              variant="destructive"
              size="sm"
              disabled={pending}
              onClick={() => startTransition(() => deleteProjectAction(project.id))}
            >
              Yes, delete
            </Button>
            <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </>
        ) : (
          <Button variant="destructive" size="sm" onClick={() => setConfirming(true)}>
            Delete project
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
