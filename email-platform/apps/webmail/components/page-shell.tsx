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
    // `relative` is load-bearing: `sr-only` uses `position: absolute`, and with no positioned
    // ancestor those boxes resolve against the initial containing block, escape this scroller's
    // clip, and stretch the DOCUMENT to the full page height — which lets the whole app shell be
    // scrolled off the window (glaring in the desktop app, which has no browser chrome).
    <div className="relative h-full overflow-auto scrollbar-soft bg-background">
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
