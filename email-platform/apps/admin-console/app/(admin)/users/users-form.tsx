'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { Input, Label } from '@email-platform/ui';
import { createUser } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

interface CreateUserFormProps {
  /** Verified domains the mailbox can be provisioned under. */
  domains: string[];
}

const SELECT_CLASS =
  'h-11 w-full rounded-[12px] border border-input bg-card px-3 text-sm shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1';

export function CreateUserForm({ domains }: CreateUserFormProps) {
  const [state, formAction] = useFormState(createUser, EMPTY_RESULT);
  const [generate, setGenerate] = useState(false);
  return (
    <form
      action={formAction}
      className="grid grid-cols-1 gap-4 sm:grid-cols-5 sm:items-end"
      noValidate
    >
      <div className="space-y-2 sm:col-span-1">
        <Label htmlFor="cu-name">Name</Label>
        <Input id="cu-name" name="displayName" required />
      </div>
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor="cu-localpart">Email</Label>
        <div className="flex items-center gap-2">
          <Input
            id="cu-localpart"
            name="localPart"
            autoComplete="off"
            pattern="[^@\s]+"
            title="No spaces or @ — just the mailbox name"
            placeholder="jane"
            required
          />
          <span className="text-sm text-muted-foreground" aria-hidden="true">
            @
          </span>
          <select
            id="cu-domain"
            name="domain"
            aria-label="Domain"
            className={SELECT_CLASS}
            required
          >
            {domains.length === 0 ? (
              <option value="">No verified domains</option>
            ) : (
              domains.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))
            )}
          </select>
        </div>
      </div>
      <div className="space-y-2 sm:col-span-1">
        <Label htmlFor="cu-password">Initial password</Label>
        {generate ? (
          <p className="flex h-11 items-center rounded-[12px] border border-dashed border-input px-3 text-sm text-muted-foreground">
            Generated on save
          </p>
        ) : (
          <Input
            id="cu-password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
        )}
      </div>
      <div className="space-y-2 sm:col-span-1">
        <Label htmlFor="cu-designation">Designation / job title</Label>
        <Input id="cu-designation" name="designation" placeholder="Head of Sales" />
      </div>
      <div className="space-y-2 sm:col-span-1">
        <Label htmlFor="cu-role">Role</Label>
        <select id="cu-role" name="role" className={SELECT_CLASS} defaultValue="user">
          <option value="user">User</option>
          <option value="agent">Agent</option>
          <option value="supervisor">Supervisor</option>
          <option value="delegated_admin">Delegated admin</option>
          <option value="compliance_officer">Compliance officer</option>
        </select>
      </div>
      <div className="flex items-center gap-2 sm:col-span-3">
        <input
          id="cu-generate"
          name="generate"
          type="checkbox"
          className="size-4 rounded border-input"
          checked={generate}
          onChange={(e) => setGenerate(e.target.checked)}
        />
        <Label htmlFor="cu-generate" className="font-normal">
          Generate a strong password (user must change on first login)
        </Label>
      </div>
      <div className="sm:col-span-2">
        <SubmitButton className="w-full">Add user</SubmitButton>
      </div>
      <div className="sm:col-span-5">
        <FormStatus result={state} />
      </div>
    </form>
  );
}
