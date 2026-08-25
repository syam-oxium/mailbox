import type { ReactNode } from 'react';
import { CrmTabs } from './crm-tabs';

/**
 * CRM shell: the section's tab bar above a scroll container each page owns. The inbox needs the
 * full remaining height for its two-pane layout, so the shell never adds padding of its own.
 */
export default function CrmLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <CrmTabs />
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}
