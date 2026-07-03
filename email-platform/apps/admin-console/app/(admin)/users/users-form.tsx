'use client';

import { useFormState } from 'react-dom';
import { Input, Label } from '@email-platform/ui';
import { createUser } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

export function CreateUserForm() {
  const [state, formAction] = useFormState(createUser, EMPTY_RESULT);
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
      <div className="space-y-2 sm:col-span-1">
        <Label htmlFor="cu-email">Email</Label>
        <Input id="cu-email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="space-y-2 sm:col-span-1">
        <Label htmlFor="cu-password">Initial password</Label>
        <Input
          id="cu-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </div>
      <div className="space-y-2 sm:col-span-1">
        <Label htmlFor="cu-role">Role</Label>
        <select
          id="cu-role"
          name="role"
          className="h-11 w-full rounded-[12px] border border-input bg-card px-3 text-sm shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
          defaultValue="user"
        >
          <option value="user">User</option>
          <option value="agent">Agent</option>
          <option value="supervisor">Supervisor</option>
          <option value="delegated_admin">Delegated admin</option>
          <option value="compliance_officer">Compliance officer</option>
        </select>
      </div>
      <div className="sm:col-span-1">
        <SubmitButton className="w-full">Add user</SubmitButton>
      </div>
      <div className="sm:col-span-5">
        <FormStatus result={state} />
      </div>
    </form>
  );
}
