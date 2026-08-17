'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@email-platform/ui';
import {
  LayoutDashboard,
  Users,
  Building2,
  Globe,
  HardDrive,
  ShieldCheck,
  ScrollText,
  Lock,
  ShieldAlert,
  Archive,
  Send,
} from 'lucide-react';

const items = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/users', label: 'Users', icon: Users },
  { href: '/organisation', label: 'Organisations', icon: Building2 },
  { href: '/domains', label: 'Domains', icon: Globe },
  { href: '/storage', label: 'Storage', icon: HardDrive },
  { href: '/policy', label: 'Mail policy', icon: ShieldCheck },
  { href: '/security', label: 'Security', icon: Lock },
  { href: '/quarantine', label: 'Quarantine', icon: ShieldAlert },
  { href: '/deliverability', label: 'Deliverability', icon: Send },
  { href: '/compliance', label: 'Compliance', icon: Archive },
  { href: '/audit', label: 'Audit log', icon: ScrollText },
];

export function AdminNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary" className="text-sidebar-foreground">
      <ul className="space-y-0.5">
        {items.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group flex min-h-[40px] items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground'
                    : 'font-medium hover:bg-accent hover:text-accent-foreground',
                )}
              >
                <Icon
                  className={cn('size-[18px] shrink-0', active ? '' : 'text-muted-foreground')}
                  aria-hidden="true"
                />
                <span className="flex-1 truncate">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
