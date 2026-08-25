'use client';

import { useState, useTransition } from 'react';
import { Badge, Button, Card, CardContent } from '@email-platform/ui';
import { Check, X } from 'lucide-react';
import { verifyWhatsAppAction } from '../actions';
import type { ActionResult } from '@app/lib/action-types';

interface CredentialRow {
  name: string;
  set: boolean;
  description: string;
}

/**
 * Read-only view of the WhatsApp connection: which env vars are present (never their values) and a
 * live round-trip to Meta. Setup instructions sit alongside because the webhook URL has to be
 * copied into the Meta app dashboard by hand.
 */
export function ConnectionPanel({
  connected,
  webhookPath,
  credentials,
}: {
  connected: boolean;
  webhookPath: string;
  credentials: CredentialRow[];
}) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <Badge variant={connected ? 'default' : 'secondary'}>
            {connected ? 'Connected' : 'Not connected'}
          </Badge>
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            {connected
              ? 'Credentials are configured. Test the connection to confirm Meta accepts them.'
              : 'Set the credentials below, then restart the app to pick them up.'}
          </p>
          <Button
            type="button"
            size="sm"
            disabled={!connected || pending}
            onClick={() =>
              startTransition(async () => {
                setResult(await verifyWhatsAppAction());
              })
            }
          >
            {pending ? 'Testing…' : 'Test connection'}
          </Button>
        </CardContent>
      </Card>

      {result?.message && (
        <p
          role="status"
          className={result.ok ? 'text-sm text-foreground' : 'text-sm text-destructive'}
        >
          {result.message}
        </p>
      )}

      <section>
        <h2 className="mb-2 font-serif text-xl">Credentials</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Configured as environment variables, like every other platform secret. This page shows
          only whether each one is present.
        </p>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {credentials.map((credential) => (
            <li key={credential.name} className="flex items-start gap-3 px-4 py-3">
              <span
                className={
                  credential.set
                    ? 'mt-0.5 rounded-full bg-primary/10 p-1 text-primary'
                    : 'mt-0.5 rounded-full bg-muted p-1 text-muted-foreground'
                }
              >
                {credential.set ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : (
                  <X className="size-3.5" aria-hidden="true" />
                )}
              </span>
              <span className="min-w-0">
                <code className="text-sm font-medium">{credential.name}</code>
                <span className="sr-only">{credential.set ? ' is set' : ' is not set'}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {credential.description}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 font-serif text-xl">Webhook</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          In the Meta app dashboard, under WhatsApp → Configuration, set the callback URL to this
          path on your public origin and subscribe to the <code>messages</code> field.
        </p>
        <pre className="overflow-x-auto rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
          https://your-domain{webhookPath}
        </pre>
        <p className="mt-2 text-xs text-muted-foreground">
          Meta signs every delivery; requests without a valid signature are rejected, so the app
          secret must be set before inbound messages will arrive.
        </p>
      </section>
    </div>
  );
}
