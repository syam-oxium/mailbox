'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@email-platform/ui';

const TABS = [
  { slug: '', label: 'Overview' },
  { slug: '/inbox', label: 'Inbox' },
  { slug: '/contacts', label: 'Contacts' },
  { slug: '/pipelines', label: 'Pipelines' },
  { slug: '/settings', label: 'Settings' },
];

/** Underline tab nav across the CRM section. */
export function CrmTabs() {
  const pathname = usePathname();
  const base = '/mail/crm';
  return (
    <nav aria-label="CRM sections" className="flex gap-1 border-b border-border px-4 md:px-8">
      {TABS.map((tab) => {
        const href = `${base}${tab.slug}`;
        const active = tab.slug === '' ? pathname === base : pathname.startsWith(href);
        return (
          <Link
            key={tab.slug}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              '-mb-px border-b-2 px-3 pb-2 pt-3 text-sm transition-colors',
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
