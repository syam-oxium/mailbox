import type { ReactNode } from 'react';

/**
 * Consistent scroll container + page header for the secondary modules (Settings, Calendar,
 * Contacts, Team inbox). The shell's <main> is overflow-hidden, so each page owns its own scroll.
 */
export function PageShell({
  title,
  description,
  actions,
  width = 'default',
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  width?: 'default' | 'wide';
  children: ReactNode;
}) {
  return (
    <div className="h-full overflow-auto scrollbar-soft bg-background">
      <div
        className={`mx-auto w-full px-4 py-6 md:px-8 ${
          width === 'wide' ? 'max-w-6xl' : 'max-w-3xl'
        }`}
      >
        <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-serif text-[1.75rem] font-normal leading-tight tracking-tight">
              {title}
            </h1>
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
        {children}
      </div>
    </div>
  );
}
