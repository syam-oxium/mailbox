'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@email-platform/ui';
import { Inbox, Star, Clock, Send, FileText, ShieldAlert, Trash2, Archive } from 'lucide-react';

const ICONS: Record<string, typeof Inbox> = {
  Inbox,
  Starred: Star,
  Snoozed: Clock,
  Sent: Send,
  Drafts: FileText,
  Spam: ShieldAlert,
  Trash: Trash2,
  Archive,
};

// Notion colours a few view icons; the rest stay muted.
const ICON_COLOR: Record<string, string> = {
  Inbox: 'text-destructive',
  Starred: 'text-warning',
};

const VIEW_NAMES = ['Inbox', 'Starred', 'Snoozed'];
const MAIL_ORDER = ['Sent', 'Drafts', 'Spam', 'Trash', 'Archive'];

export function MailNav({
  folders,
  onNavigate,
}: {
  folders: { name: string; unread: number }[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  const renderItem = ({ name, unread }: { name: string; unread: number }) => {
    const Icon = ICONS[name] ?? Inbox;
    const href = `/mail/${name}`;
    const active = decodeURIComponent(pathname) === href;
    return (
      <li key={name}>
        <Link
          href={href}
          onClick={onNavigate}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex min-h-[30px] items-center gap-2.5 rounded-md px-2 py-1 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            active
              ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
              : 'text-sidebar-foreground hover:bg-accent hover:text-accent-foreground',
          )}
        >
          <Icon
            className={cn('size-[18px] shrink-0', ICON_COLOR[name] ?? 'text-muted-foreground')}
            aria-hidden="true"
          />
          <span className="flex-1 truncate">{name}</span>
          {unread > 0 && (
            <span
              aria-label={`${unread} unread`}
              className="shrink-0 text-xs tabular-nums text-muted-foreground"
            >
              {unread}
            </span>
          )}
        </Link>
      </li>
    );
  };

  const views = folders.filter((f) => VIEW_NAMES.includes(f.name));
  const mail = folders
    .filter((f) => !VIEW_NAMES.includes(f.name))
    .sort((a, b) => MAIL_ORDER.indexOf(a.name) - MAIL_ORDER.indexOf(b.name));

  const groups = [
    { label: 'Views', items: views },
    { label: 'Mail', items: mail },
  ].filter((g) => g.items.length > 0);

  return (
    <nav aria-label="Mailbox folders" className="space-y-3 text-sidebar-foreground">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">{group.label}</p>
          <ul className="space-y-0.5">{group.items.map(renderItem)}</ul>
        </div>
      ))}
    </nav>
  );
}
