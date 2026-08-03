'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@email-platform/ui';

const TABS = [
  { slug: '', label: 'Work items' },
  { slug: '/cycles', label: 'Cycles' },
  { slug: '/modules', label: 'Modules' },
  { slug: '/settings', label: 'Settings' },
];

/** Underline tab nav under the project header. */
export function ProjectTabs({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const base = `/mail/tasks/projects/${projectId}`;
  return (
    <nav aria-label="Project sections" className="mt-3 flex gap-1">
      {TABS.map((tab) => {
        const href = `${base}${tab.slug}`;
        const active =
          tab.slug === ''
            ? pathname === base || pathname.startsWith(`${base}/items`)
            : pathname.startsWith(href);
        return (
          <Link
            key={tab.slug}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'border-b-2 px-3 pb-2 text-sm transition-colors',
              active
                ? 'border-primary font-medium text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
