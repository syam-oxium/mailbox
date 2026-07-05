import { Avatar, AvatarFallback, Badge, cn } from '@email-platform/ui';
import { Search } from 'lucide-react';
import { platform, ensureSeeded } from '@app/lib/platform';
import { PageShell } from '@app/components/page-shell';
import { avatarClass } from '@app/lib/ui-helpers';

export const dynamic = 'force-dynamic';

interface ContactItem {
  id: string;
  firstName: string;
  lastName: string;
  org?: string;
  emails: { address: string }[];
}

export default async function ContactsPage(props: { searchParams?: Promise<{ q?: string }> }) {
  const searchParams = await props.searchParams;
  await ensureSeeded();
  const q = searchParams?.q ?? '';
  const personal = await platform.contacts.search(platform.owner, q);
  const gal = (await platform.contacts.refreshGal(platform.owner)).filter(
    (c) =>
      !q || `${c.firstName} ${c.lastName} ${c.org ?? ''}`.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <PageShell
      title="Contacts"
      description="Personal contacts plus the organization directory (GAL)."
    >
      <form role="search" className="relative mb-8 max-w-md" action="/mail/contacts" method="get">
        <label htmlFor="q" className="sr-only">
          Search contacts
        </label>
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          id="q"
          name="q"
          defaultValue={q}
          placeholder="Search name, org, email…"
          className="h-11 w-full rounded-full border border-input bg-secondary/60 pl-10 pr-4 text-sm shadow-soft focus-visible:border-ring focus-visible:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </form>

      <div className="grid gap-6 lg:grid-cols-2">
        <ContactList title="Personal" contacts={personal} badge="personal" />
        <ContactList title="Directory (GAL)" contacts={gal} badge="gal" />
      </div>
    </PageShell>
  );
}

function ContactList({
  title,
  contacts,
  badge,
}: {
  title: string;
  contacts: ContactItem[];
  badge: 'personal' | 'gal';
}) {
  return (
    <section aria-label={title}>
      <h2 className="mb-3 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h2>
      {contacts.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card/50 p-8 text-center text-sm text-muted-foreground">
          No contacts.
        </p>
      ) : (
        <ul className="space-y-2">
          {contacts.map((c) => {
            const name = `${c.firstName} ${c.lastName}`.trim() || c.org || '(no name)';
            const seed = c.emails[0]?.address ?? name;
            const init =
              (c.firstName[0] ?? '') + (c.lastName[0] ?? '') || name.slice(0, 2).toUpperCase();
            return (
              <li
                key={c.id}
                className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-soft transition-shadow hover:shadow-card"
              >
                <Avatar className="size-10 shrink-0">
                  <AvatarFallback className={cn('text-xs font-semibold', avatarClass(seed))}>
                    {init.toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-semibold">{name}</p>
                    <Badge variant={badge === 'gal' ? 'outline' : 'secondary'}>{badge}</Badge>
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {c.org ? `${c.org} · ` : ''}
                    {c.emails[0]?.address ?? ''}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
