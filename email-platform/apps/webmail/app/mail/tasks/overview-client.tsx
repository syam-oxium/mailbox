'use client';

import Link from 'next/link';
import { Card, CardContent, Progress } from '@email-platform/ui';
import { AlertTriangle, CircleCheck, ListTodo, PenLine } from 'lucide-react';
import { progressOf, type ItemVM, type MemberVM, type ProjectVM, type StateVM } from './work-lib';
import { MemberStack, PriorityIcon, ProjectGlyph, StateDot } from './components/atoms';

export interface OverviewData {
  me: string;
  members: MemberVM[];
  projects: ProjectVM[];
  statesByProject: Record<string, StateVM[]>;
  itemsByProject: Record<string, ItemVM[]>;
  assigned: ItemVM[];
  createdCount: number;
}

/** My Work stat tiles, assigned-to-me list and the projects grid. */
export function OverviewClient({ data }: { data: OverviewData }) {
  const { projects, statesByProject, itemsByProject, assigned, createdCount } = data;
  const stateOf = (item: ItemVM): StateVM | undefined =>
    statesByProject[item.projectId]?.find((s) => s.id === item.stateId);
  const openAssigned = assigned.filter((i) => !i.completedAt);
  const overdue = assigned.filter((i) => i.overdue);
  const completed = assigned.filter((i) => Boolean(i.completedAt));

  const stats = [
    { label: 'Assigned to you', value: openAssigned.length, icon: ListTodo, tone: 'text-primary' },
    { label: 'Overdue', value: overdue.length, icon: AlertTriangle, tone: 'text-red-500' },
    { label: 'Completed', value: completed.length, icon: CircleCheck, tone: 'text-emerald-500' },
    { label: 'Created by you', value: createdCount, icon: PenLine, tone: 'text-muted-foreground' },
  ];

  return (
    <div className="space-y-8">
      <section aria-label="My work summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ label, value, icon: Icon, tone }) => (
          <Card key={label} className="rounded-2xl shadow-soft">
            <CardContent className="flex items-center gap-3 p-4">
              <Icon className={`size-5 ${tone}`} aria-hidden="true" />
              <div>
                <p className="text-2xl font-semibold leading-none">{value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      {openAssigned.length > 0 && (
        <section className="space-y-2" aria-label="Assigned to you">
          <h2 className="font-serif text-xl">Your work</h2>
          <div className="overflow-hidden rounded-xl border border-border">
            {openAssigned.slice(0, 8).map((item) => {
              const state = stateOf(item);
              const project = projects.find((p) => p.id === item.projectId);
              return (
                <Link
                  key={item.id}
                  href={`/mail/tasks/projects/${item.projectId}/items/${item.id}`}
                  className="flex items-center gap-3 border-b border-border bg-card px-3 py-2 text-sm transition-colors last:border-0 hover:bg-accent/50"
                >
                  <span className="w-16 shrink-0 font-mono text-[11px] text-muted-foreground">
                    {item.key}
                  </span>
                  <PriorityIcon priority={item.priority} />
                  <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
                  {item.overdue && (
                    <span className="rounded-md border border-red-500/40 px-1.5 py-0.5 text-[10px] text-red-500">
                      overdue
                    </span>
                  )}
                  {state && (
                    <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex">
                      <StateDot group={state.group} color={state.color} />
                      {state.name}
                    </span>
                  )}
                  {project && (
                    <ProjectGlyph
                      name={project.name}
                      color={project.color}
                      icon={project.icon}
                      size="sm"
                    />
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-2" aria-label="Projects">
        <h2 className="font-serif text-xl">Projects</h2>
        {projects.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card/50 p-12 text-center">
            <ListTodo className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              No projects yet. Create your first project to start planning work.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {projects.map((project) => {
              const items = itemsByProject[project.id] ?? [];
              const states = statesByProject[project.id] ?? [];
              const progress = progressOf(items, states);
              return (
                <Link
                  key={project.id}
                  href={`/mail/tasks/projects/${project.id}`}
                  className="group rounded-2xl border border-border bg-card p-4 shadow-soft transition-shadow hover:shadow-card"
                >
                  <div className="flex items-start gap-3">
                    <ProjectGlyph
                      name={project.name}
                      color={project.color}
                      icon={project.icon}
                      size="lg"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-baseline gap-2">
                        <span className="truncate font-medium">{project.name}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {project.identifier}
                        </span>
                      </p>
                      {project.description && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                          {project.description}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-3">
                    <Progress value={progress.pct} className="h-1.5 flex-1" />
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {progress.completed}/{progress.total}
                    </span>
                    <MemberStack ids={project.memberIds} members={data.members} />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
