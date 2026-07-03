import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@email-platform/ui';
import { LifeBuoy, Keyboard } from 'lucide-react';
import { PageShell } from '@app/components/page-shell';

export const dynamic = 'force-dynamic';

/**
 * Consistent Help location (Doc-2 UI-A11Y-053, WCAG 3.2.6): help/contact + shortcut reference is
 * reachable from the same place (the shell header) on every admin view.
 */
export default function HelpPage() {
  return (
    <PageShell title="Help & shortcuts" description="Support contacts and keyboard reference.">
      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="contact-h">
          <Card className="h-full shadow-card">
            <CardHeader>
              <div className="flex items-center gap-3">
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
                  <LifeBuoy className="size-5" aria-hidden="true" />
                </span>
                <CardTitle id="contact-h">Contact</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <CardDescription>
                Reach platform operations at{' '}
                <a
                  className="font-medium text-foreground underline underline-offset-2"
                  href="mailto:ops@example.com"
                >
                  ops@example.com
                </a>{' '}
                or open a ticket from your internal service desk.
              </CardDescription>
            </CardContent>
          </Card>
        </section>

        <section aria-labelledby="kbd-h">
          <Card className="h-full shadow-card">
            <CardHeader>
              <div className="flex items-center gap-3">
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
                  <Keyboard className="size-5" aria-hidden="true" />
                </span>
                <CardTitle id="kbd-h">Keyboard shortcuts</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <CardDescription>
                Single-character shortcuts require a modifier and can be remapped. Use{' '}
                <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-secondary px-1.5 text-xs font-medium text-foreground shadow-soft">
                  Tab
                </kbd>{' '}
                /{' '}
                <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-secondary px-1.5 text-xs font-medium text-foreground shadow-soft">
                  Shift
                </kbd>
                +
                <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-secondary px-1.5 text-xs font-medium text-foreground shadow-soft">
                  Tab
                </kbd>{' '}
                to move between regions and{' '}
                <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-secondary px-1.5 text-xs font-medium text-foreground shadow-soft">
                  Enter
                </kbd>{' '}
                to activate.
              </CardDescription>
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
                <dt className="flex items-center gap-1">
                  <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-secondary px-1.5 text-xs font-medium text-foreground shadow-soft">
                    g
                  </kbd>{' '}
                  <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-secondary px-1.5 text-xs font-medium text-foreground shadow-soft">
                    u
                  </kbd>
                </dt>
                <dd className="text-muted-foreground">Go to Users</dd>
                <dt className="flex items-center gap-1">
                  <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-secondary px-1.5 text-xs font-medium text-foreground shadow-soft">
                    g
                  </kbd>{' '}
                  <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-secondary px-1.5 text-xs font-medium text-foreground shadow-soft">
                    q
                  </kbd>
                </dt>
                <dd className="text-muted-foreground">Go to Quarantine</dd>
                <dt className="flex items-center gap-1">
                  <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-secondary px-1.5 text-xs font-medium text-foreground shadow-soft">
                    ?
                  </kbd>
                </dt>
                <dd className="text-muted-foreground">Open this help</dd>
              </dl>
            </CardContent>
          </Card>
        </section>
      </div>
    </PageShell>
  );
}
