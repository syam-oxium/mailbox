import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Avatar, AvatarFallback, Badge, cn } from '@email-platform/ui';
import { AlertCircle, Settings } from 'lucide-react';
import { platform } from '@app/lib/platform';
import { avatarClass, formatFullTime, formatListTime, initials } from '@app/lib/ui-helpers';
import { SafeHtml } from '@app/components/safe-html';
import { ExternalCompose } from './external-compose';

export const dynamic = 'force-dynamic';

/** Colour token → dot background. Matches the set cycled by the service (ACCOUNT_COLORS). */
const COLOR_DOT: Record<string, string> = {
  highlight: 'bg-highlight',
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
};

function addressLabel(a: { name: string; address: string }): string {
  return a.name || a.address;
}

/**
 * Live inbox of one linked external account (SYS-EXT-001): newest messages pulled over IMAP on each
 * load, a reading pane for the selected message (`?m=<uid>`), and compose/reply that send through
 * the account's own SMTP server. A connection failure renders as an actionable error state — the
 * user's primary mailbox is never affected by a broken external account.
 */
export default async function ExternalAccountPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { m?: string };
}) {
  const owner = platform.owner;
  const account = await platform.externalMail
    .getAccount({ ownerEmail: owner, id: params.id })
    .catch(() => null);
  if (!account) notFound();

  let messages: Awaited<ReturnType<typeof platform.externalMail.listInbox>> = [];
  let loadError: string | null = null;
  try {
    messages = await platform.externalMail.listInbox({ ownerEmail: owner, id: account.id });
  } catch (e) {
    loadError = e instanceof Error ? e.message : 'Could not load this inbox.';
  }

  const uid = searchParams.m ? Number.parseInt(searchParams.m, 10) : null;
  const open =
    uid !== null && !loadError && Number.isInteger(uid)
      ? await platform.externalMail
          .readMessage({ ownerEmail: owner, id: account.id, uid })
          .catch(() => null)
      : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <span
          className={cn('size-2.5 shrink-0 rounded-full', COLOR_DOT[account.color] ?? 'bg-primary')}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold">{account.displayName}</h1>
          <p className="truncate text-xs text-muted-foreground">
            {account.accountEmail} · {account.providerLabel} · live via IMAP
          </p>
        </div>
        <ExternalCompose accountId={account.id} accountEmail={account.accountEmail} />
      </header>

      {loadError ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="max-w-md space-y-3 rounded-xl border border-border bg-card p-6 text-center shadow-card">
            <AlertCircle className="mx-auto size-8 text-destructive" aria-hidden="true" />
            <p className="text-sm font-semibold">Couldn’t reach {account.providerLabel}</p>
            <p className="text-sm text-muted-foreground">{loadError}</p>
            <Link
              href="/mail/settings"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              <Settings className="size-4" aria-hidden="true" />
              Check the account in Settings
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <div
            className={cn(
              'min-h-0 w-full shrink-0 overflow-y-auto border-r border-border md:w-[380px]',
              open && 'hidden md:block',
            )}
          >
            {messages.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                This inbox is empty.
              </p>
            ) : (
              <ul>
                {messages.map((m) => {
                  const active = uid === m.uid;
                  return (
                    <li key={m.uid}>
                      <Link
                        href={`/mail/accounts/${account.id}?m=${m.uid}`}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex gap-3 border-b border-border px-4 py-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                          active && 'bg-sidebar-accent',
                        )}
                      >
                        <Avatar className="mt-0.5 size-8 shrink-0">
                          <AvatarFallback
                            className={cn('text-xs font-semibold', avatarClass(m.from.address))}
                          >
                            {initials(addressLabel(m.from))}
                          </AvatarFallback>
                        </Avatar>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span
                              className={cn(
                                'truncate text-[13px]',
                                m.seen ? 'text-muted-foreground' : 'font-semibold',
                              )}
                            >
                              {addressLabel(m.from)}
                            </span>
                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                              {formatListTime(m.date.toISOString())}
                            </span>
                          </span>
                          <span
                            className={cn(
                              'block truncate text-[13px]',
                              m.seen ? 'text-muted-foreground' : 'font-medium',
                            )}
                          >
                            {m.subject}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {open ? (
              <article className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
                <Link
                  href={`/mail/accounts/${account.id}`}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground md:hidden"
                >
                  ← Back to list
                </Link>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold">{open.subject}</h2>
                  <p className="text-sm text-muted-foreground">
                    From {addressLabel(open.from)} &lt;{open.from.address}&gt; ·{' '}
                    {formatFullTime(open.date.toISOString())}
                  </p>
                  {open.to.length > 0 && (
                    <p className="truncate text-xs text-muted-foreground">
                      To {open.to.map(addressLabel).join(', ')}
                      {open.cc.length > 0 && <> · Cc {open.cc.map(addressLabel).join(', ')}</>}
                    </p>
                  )}
                </div>
                {open.html ? (
                  // External HTML is untrusted — SafeHtml sanitizes before render.
                  <SafeHtml html={open.html} className="prose prose-sm max-w-none break-words" />
                ) : (
                  <p className="whitespace-pre-wrap break-words text-sm">{open.text ?? ''}</p>
                )}
                <div className="border-t border-border pt-4">
                  {/* Keyed by uid so switching messages remounts the reply form with fresh seeds. */}
                  <ExternalCompose
                    key={open.uid}
                    accountId={account.id}
                    accountEmail={account.accountEmail}
                    initialTo={open.from.address}
                    initialSubject={
                      open.subject.toLowerCase().startsWith('re:')
                        ? open.subject
                        : `Re: ${open.subject}`
                    }
                    triggerLabel="Reply"
                    inline
                  />
                </div>
              </article>
            ) : (
              <div className="hidden h-full items-center justify-center md:flex">
                <div className="space-y-1 text-center">
                  <Badge variant="secondary">{account.providerLabel}</Badge>
                  <p className="text-sm text-muted-foreground">Select a message to read it.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
