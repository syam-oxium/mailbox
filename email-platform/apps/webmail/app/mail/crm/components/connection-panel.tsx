'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Badge, Button, Card, CardContent, Input, Label } from '@email-platform/ui';
import { Check, ChevronDown, X } from 'lucide-react';
import {
  clearWhatsAppCredentialAction,
  saveWhatsAppCredentialAction,
  verifyWhatsAppAction,
} from '../actions';
import type { ActionResult } from '@app/lib/action-types';

interface CredentialRow {
  key: string;
  envVar: string;
  label: string;
  description: string;
  secret: boolean;
  steps: string[];
  source: 'saved' | 'env' | null;
  /** Server-computed safe hint (full phone id, last-4 mask for secrets) — never a raw secret. */
  preview: string | null;
}

/**
 * The WhatsApp connection panel. Each credential is its own expandable section: step-by-step
 * instructions for finding the value in Meta's dashboards, plus a save field (admins only) that
 * applies immediately — env vars stay as the fallback for automated deploys. Values are write-
 * only from here; the server only ever reports presence and a masked hint.
 */
export function ConnectionPanel({
  connected,
  canManage,
  webhookUrl,
  credentials,
}: {
  connected: boolean;
  canManage: boolean;
  webhookUrl: string;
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
              : 'Open each credential below for where to find it in Meta and save it here — changes apply immediately, no restart needed.'}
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
          {canManage
            ? 'Expand a credential for step-by-step instructions and a field to save it. Saved values are stored server-side, never shown again, and override the matching environment variable.'
            : 'Expand a credential for step-by-step instructions. Only an admin can save values here.'}
        </p>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {credentials.map((credential) => (
            <CredentialSection key={credential.key} credential={credential} canManage={canManage} />
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 font-serif text-xl">Webhook</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Inbound messages arrive on this URL. Save the app secret and verify token above first,
          then register it in the Meta dashboard:
        </p>
        <pre className="overflow-x-auto rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
          {webhookUrl}
        </pre>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>On developers.facebook.com open your app, then WhatsApp → Configuration.</li>
          <li>
            Under Webhook choose Edit, paste the callback URL above and your verify token, and press
            “Verify and save” — Meta calls the URL during this step, so the deployment must be
            reachable over HTTPS.
          </li>
          <li>
            Press Manage next to “Webhook fields” and subscribe to the <code>messages</code> field.
          </li>
        </ol>
        <p className="mt-2 text-xs text-muted-foreground">
          Meta signs every delivery; requests without a valid signature are rejected, so the app
          secret must be saved before inbound messages will arrive.
        </p>
      </section>
    </div>
  );
}

const SOURCE_LABEL: Record<'saved' | 'env', string> = {
  saved: 'Saved in settings',
  env: 'From server env',
};

/** One expandable credential: status row → instructions + (admin-only) save field. */
function CredentialSection({
  credential,
  canManage,
}: {
  credential: CredentialRow;
  canManage: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const isSet = credential.source !== null;
  const panelId = `credential-${credential.key}`;

  const run = (action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const outcome = await action();
      setResult(outcome);
      if (outcome.ok) {
        setValue('');
        router.refresh();
      }
    });

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40"
      >
        <span
          className={
            isSet
              ? 'mt-0.5 rounded-full bg-primary/10 p-1 text-primary'
              : 'mt-0.5 rounded-full bg-muted p-1 text-muted-foreground'
          }
        >
          {isSet ? (
            <Check className="size-3.5" aria-hidden="true" />
          ) : (
            <X className="size-3.5" aria-hidden="true" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{credential.label}</span>
            <Badge variant={isSet ? 'default' : 'secondary'} className="font-normal">
              {credential.source ? SOURCE_LABEL[credential.source] : 'Not set'}
            </Badge>
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {credential.description}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`mt-1 size-4 shrink-0 text-muted-foreground transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div id={panelId} className="space-y-4 border-t border-border/60 bg-muted/20 px-4 py-4">
          <div>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Where to find it
            </h3>
            <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
              {credential.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>

          {canManage ? (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                run(() => saveWhatsAppCredentialAction(credential.key, value));
              }}
            >
              <Label htmlFor={`${panelId}-input`} className="text-xs">
                {credential.preview
                  ? `Current value: ${credential.preview} — paste a new one to replace it.`
                  : `Paste the ${credential.label.toLowerCase()} here.`}
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id={`${panelId}-input`}
                  type={credential.secret ? 'password' : 'text'}
                  autoComplete="off"
                  spellCheck={false}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  placeholder={credential.secret ? '••••••••' : 'e.g. 123456789012345'}
                  className="h-9 w-full max-w-md font-mono text-sm"
                />
                <Button type="submit" size="sm" disabled={pending || !value.trim()}>
                  {pending ? 'Saving…' : 'Save'}
                </Button>
                {credential.source === 'saved' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => run(() => clearWhatsAppCredentialAction(credential.key))}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              Ask an admin to save this credential — or set it on the server as an environment
              variable.
            </p>
          )}

          {result?.message && (
            <p
              role="status"
              className={result.ok ? 'text-sm text-foreground' : 'text-sm text-destructive'}
            >
              {result.message}
            </p>
          )}

          <p className="text-xs text-muted-foreground">
            Prefer configuring on the server? Set <code>{credential.envVar}</code> in the deployment
            environment and restart — a value saved here overrides it.
          </p>
        </div>
      )}
    </li>
  );
}
