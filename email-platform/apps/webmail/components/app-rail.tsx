'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@email-platform/ui';
import {
  Inbox,
  Users,
  CalendarDays,
  Contact,
  MessageSquare,
  MessagesSquare,
  ListTodo,
  FileSignature,
  HardDrive,
  Settings,
  LifeBuoy,
  Video,
} from 'lucide-react';
import { isSystemFolder } from '@app/lib/system-folders';

interface RailModule {
  href: string;
  label: string;
  icon: typeof Inbox;
  /** Custom active predicate; defaults to prefix/equality on `href`. */
  isActive?: (pathname: string) => boolean;
}

/** Mail owns the folder/thread routes, not the sibling module routes. */
function isMailModuleActive(pathname: string): boolean {
  const p = decodeURIComponent(pathname);
  if (p === '/mail' || p.startsWith('/mail/thread')) return true;
  const segment = p.split('/')[2] ?? '';
  return isSystemFolder(segment);
}

const TOP: readonly RailModule[] = [
  { href: '/mail/Inbox', label: 'Mail', icon: Inbox, isActive: isMailModuleActive },
  { href: '/mail/shared', label: 'Team inbox', icon: Users },
  { href: '/mail/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/mail/contacts', label: 'Contacts', icon: Contact },
  { href: '/mail/chats', label: 'Chats', icon: MessageSquare },
  { href: '/mail/crm', label: 'WhatsApp CRM', icon: MessagesSquare },
  { href: '/mail/meet', label: 'Meet', icon: Video },
  { href: '/mail/tasks', label: 'Tasks', icon: ListTodo },
  { href: '/mail/documents', label: 'Documents', icon: FileSignature },
  { href: '/mail/drive', label: 'Drive', icon: HardDrive },
] as const;

const BOTTOM: readonly RailModule[] = [
  { href: '/mail/settings', label: 'Settings', icon: Settings },
  { href: '/mail/support', label: 'Support', icon: LifeBuoy },
] as const;

/**
 * Zoho-style far-left app switcher (UI-IA): a slim vertical rail of workspace modules. Mail is
 * active across the folder/thread routes; every other module owns its own route prefix. Shared by
 * the desktop shell and the mobile drawer (rendered above the folder sidebar).
 */
export function AppRail({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  const renderItem = ({ href, label, icon: Icon, isActive }: RailModule) => {
    const active = isActive
      ? isActive(pathname)
      : pathname === href || pathname.startsWith(`${href}/`);
    return (
      <Link
        key={href}
        href={href}
        onClick={onNavigate}
        aria-label={label}
        title={label}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex items-center justify-center rounded-lg p-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          active
            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
            : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
        )}
      >
        <Icon className="size-5 shrink-0" aria-hidden="true" />
      </Link>
    );
  };

  return (
    <nav
      aria-label="Workspace modules"
      // `data-app-rail` is the hook the macOS desktop shell styles against: it hosts the window's
      // traffic lights, the way WhatsApp and Slack put them above their icon rail. Nothing else in
      // the app should claim this attribute.
      data-app-rail=""
      className="flex h-full w-14 shrink-0 flex-col gap-1 border-r border-sidebar-border bg-sidebar p-1.5 text-sidebar-foreground"
    >
      <div className="flex flex-col gap-1">{TOP.map(renderItem)}</div>
      <div className="mt-auto flex flex-col gap-1">{BOTTOM.map(renderItem)}</div>
    </nav>
  );
}
