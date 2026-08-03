import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NotFoundError } from '@email-platform/domain-core';
import { platform, ensureSeeded } from '@app/lib/platform';
import { toProjectVM } from '../../work-vm';
import { ProjectGlyph } from '../../components/atoms';
import { ProjectTabs } from './project-tabs';

export const dynamic = 'force-dynamic';

/** Project shell: header (glyph, name, identifier) + tab nav shared by every project page. */
export default async function ProjectLayout({
  params,
  children,
}: {
  params: { projectId: string };
  children: ReactNode;
}) {
  await ensureSeeded();
  let project;
  try {
    project = toProjectVM(await platform.work.getProject(params.projectId));
  } catch (error: unknown) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      <header className="border-b border-border px-4 pt-4 md:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/mail/tasks"
            className="text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            Projects
          </Link>
          <span className="text-xs text-muted-foreground">/</span>
          <ProjectGlyph name={project.name} color={project.color} icon={project.icon} size="sm" />
          <h1 className="truncate font-serif text-lg leading-tight">{project.name}</h1>
          <span className="font-mono text-[10px] text-muted-foreground">{project.identifier}</span>
        </div>
        <ProjectTabs projectId={project.id} />
      </header>
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
    </div>
  );
}
