'use client';

import { useFormState } from 'react-dom';
import { Label } from '@email-platform/ui';
import { updatePolicy } from '@app/lib/actions';
import { EMPTY_RESULT, type ActionResult } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

interface Props {
  sendingMode: 'relay' | 'direct';
  dmarcRejectEnforced: boolean;
  externalBannerEnabled: boolean;
}

export function PolicyForm(props: Props) {
  const [state, formAction] = useFormState<ActionResult, FormData>(updatePolicy, EMPTY_RESULT);
  return (
    <form action={formAction} className="space-y-6" noValidate>
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Outbound sending mode</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-input bg-secondary/50 px-3 py-2.5 text-sm shadow-soft has-[:checked]:border-primary has-[:checked]:bg-highlight">
            <input
              type="radio"
              name="sendingMode"
              value="relay"
              defaultChecked={props.sendingMode === 'relay'}
              className="size-4 border-input accent-[hsl(var(--primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            Relay (smart-host)
          </label>
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-input bg-secondary/50 px-3 py-2.5 text-sm shadow-soft has-[:checked]:border-primary has-[:checked]:bg-highlight">
            <input
              type="radio"
              name="sendingMode"
              value="direct"
              defaultChecked={props.sendingMode === 'direct'}
              className="size-4 border-input accent-[hsl(var(--primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            Direct (own MTA/IP)
          </label>
        </div>
      </fieldset>

      <div className="space-y-3">
        <div className="flex items-center gap-3 rounded-lg bg-secondary/50 px-3 py-2.5 text-sm">
          <input
            id="dmarc"
            type="checkbox"
            name="dmarcRejectEnforced"
            defaultChecked={props.dmarcRejectEnforced}
            className="size-4 rounded border-input accent-[hsl(var(--primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Label htmlFor="dmarc" className="font-normal">
            Enforce DMARC <code>p=reject</code> on inbound
          </Label>
        </div>

        <div className="flex items-center gap-3 rounded-lg bg-secondary/50 px-3 py-2.5 text-sm">
          <input
            id="banner"
            type="checkbox"
            name="externalBannerEnabled"
            defaultChecked={props.externalBannerEnabled}
            className="size-4 rounded border-input accent-[hsl(var(--primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Label htmlFor="banner" className="font-normal">
            Show “external sender” banner on inbound mail
          </Label>
        </div>
      </div>

      <FormStatus result={state} />
      <SubmitButton>Save policy</SubmitButton>
    </form>
  );
}
