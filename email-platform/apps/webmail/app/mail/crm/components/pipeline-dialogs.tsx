'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
} from '@email-platform/ui';
import { Plus } from 'lucide-react';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { createDealAction, createPipelineAction } from '../actions';
import type { ContactVM, PipelineVM } from '../crm-lib';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'AUD', 'CAD'];

/** Closes the dialog only when the action succeeded, so validation errors stay visible. */
function useClosingFormState(
  action: (prev: typeof EMPTY_RESULT, data: FormData) => Promise<typeof EMPTY_RESULT>,
  close: () => void,
) {
  return useFormState(async (prev: typeof EMPTY_RESULT, data: FormData) => {
    const result = await action(prev, data);
    if (result.ok) close();
    return result;
  }, EMPTY_RESULT);
}

export function NewPipelineDialog() {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useClosingFormState(createPipelineAction, () => setOpen(false));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm">
          <Plus className="mr-1.5 size-4" aria-hidden="true" />
          New pipeline
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New pipeline</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="pipeline-name">Name</Label>
            <Input id="pipeline-name" name="name" placeholder="Sales" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pipeline-currency">Currency</Label>
            <select
              id="pipeline-currency"
              name="currency"
              defaultValue="USD"
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              Applies to every deal on this pipeline; it cannot be changed per deal.
            </p>
          </div>
          {!state.ok && state.message && (
            <p role="alert" className="text-sm text-destructive">
              {state.message}
            </p>
          )}
          <DialogFooter>
            <Button type="submit">Create pipeline</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NewDealDialog({
  pipeline,
  contacts,
}: {
  pipeline: PipelineVM;
  contacts: ContactVM[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useClosingFormState(createDealAction, () => setOpen(false));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="secondary">
          <Plus className="mr-1.5 size-4" aria-hidden="true" />
          New deal
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New deal in {pipeline.name}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-3">
          <input type="hidden" name="pipelineId" value={pipeline.id} />
          <div className="space-y-1.5">
            <Label htmlFor="deal-title">Title</Label>
            <Input id="deal-title" name="title" placeholder="Acme — 20 seats" required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="deal-value">Value ({pipeline.currency})</Label>
              <Input id="deal-value" name="value" type="number" min="0" step="1" defaultValue="0" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="deal-stage">Stage</Label>
              <select
                id="deal-stage"
                name="stageId"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {pipeline.stages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deal-contact">Contact</Label>
            <select
              id="deal-contact"
              name="contactId"
              defaultValue=""
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">No contact</option>
              {contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.name}
                </option>
              ))}
            </select>
          </div>
          {!state.ok && state.message && (
            <p role="alert" className="text-sm text-destructive">
              {state.message}
            </p>
          )}
          <DialogFooter>
            <Button type="submit">Create deal</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
