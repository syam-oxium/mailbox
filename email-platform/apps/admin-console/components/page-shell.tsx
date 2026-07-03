import type { ReactNode } from 'react';

/**
 * Consistent scroll container + page header for admin surfaces. The shell's <main> is
 * overflow-hidden, so each page owns its own scroll.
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
        className={`mx-auto w-full px-4 py-8 md:px-8 ${
          width === 'wide' ? 'max-w-6xl' : 'max-w-4xl'
        }`}
      >
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
            {description && <p className="mt-1 text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
        {children}
      </div>
    </div>
  );
}
