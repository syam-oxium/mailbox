import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Avatar, AvatarFallback, Badge, cn } from '@email-platform/ui';
import { AlertCircle, Settings } from 'lucide-react';
import {
  EXTERNAL_FOLDERS,
  isExternalFolder,
  type ExternalFolder,
} from '@email-platform/external-mailbox';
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
  searchParams: { m?: string; f?: string };
}) {
  const owner = platform.owner;
  const account = await platform.externalMail
    .getAccount({ ownerEmail: owner, id: params.id })
    .catch(() => null);
  if (!account) notFound();

  const folder: ExternalFolder =
    searchParams.f && isExternalFolder(searchParams.f) ? searchParams.f : 'inbox';
  const folderLabel = EXTERNAL_FOLDERS.find((f) => f.key === folder)?.label ?? 'Inbox';
  // Sent/Drafts rows lead with the recipient — the sender is always the user themselves there.
  const showRecipient = folder === 'sent' || folder === 'drafts';
  const folderQuery = folder === 'inbox' ? '' : `f=${folder}&`;

  const uid = searchParams.m ? Number.parseInt(searchParams.m, 10) : null;
  const wantOpen = uid !== null && Number.isInteger(uid);

  // Fetch the folder list AND the open message CONCURRENTLY — they're independent IMAP reads, and with
  // the connector's warm-connection pool they run on separate connections, so opening a message costs
  // max(list, detail) instead of list + detail sequentially.
  const [listResult, openResult] = await Promise.all([
    platform.externalMail
      .listFolder({ ownerEmail: owner, id: account.id, folder })
      .then((messages) => ({ ok: true as const, messages }))
      .catch((e: unknown) => ({
        ok: false as const,
        error: e instanceof Error ? e.message : 'Could not load this folder.',
      })),
    wantOpen
      ? platform.externalMail
          .readMessage({ ownerEmail: owner, id: account.id, folder, uid })
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const messages = listResult.ok ? listResult.messages : [];
  const loadError = listResult.ok ? null : listResult.error;
  // If the folder itself couldn't load (broken account), don't render a detail from a half-working read.
  const open = loadError ? null : openResult;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <span
          className={cn('size-2.5 shrink-0 rounded-full', COLOR_DOT[account.color] ?? 'bg-primary')}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold">
            {account.displayName}
            <span className="font-normal text-muted-foreground"> · {folderLabel}</span>
          </h1>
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
                Nothing in {folderLabel}.
              </p>
            ) : (
              <ul>
                {messages.map((m) => {
                  const active = uid === m.uid;
                  // Sent/Drafts: lead with who it's addressed to; everywhere else, the sender.
                  const principal =
                    showRecipient && m.to?.[0]
                      ? `To ${m.to.map(addressLabel).join(', ')}`
                      : addressLabel(m.from);
                  const avatarSeed = showRecipient && m.to?.[0] ? m.to[0].address : m.from.address;
                  return (
                    <li key={m.uid}>
                      <Link
                        href={`/mail/accounts/${account.id}?${folderQuery}m=${m.uid}`}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex gap-3 border-b border-border px-4 py-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                          active && 'bg-sidebar-accent',
                        )}
                      >
                        <Avatar className="mt-0.5 size-8 shrink-0">
                          <AvatarFallback
                            className={cn('text-xs font-semibold', avatarClass(avatarSeed))}
                          >
                            {initials(principal.replace(/^To /, ''))}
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
                              {principal}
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
                  href={
                    folder === 'inbox'
                      ? `/mail/accounts/${account.id}`
                      : `/mail/accounts/${account.id}?f=${folder}`
                  }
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
