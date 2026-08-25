'use client';

import { useMemo, useState, useTransition } from 'react';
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
  Textarea,
} from '@email-platform/ui';
import { Plus, Trash2 } from 'lucide-react';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { createContactAction, deleteContactAction } from '../actions';
import type { ContactVM } from '../crm-lib';

/** Contact table with search and an add dialog. */
export function ContactsView({ contacts }: { contacts: ContactVM[] }) {
  const [query, setQuery] = useState('');
  const [, startTransition] = useTransition();

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return contacts;
    return contacts.filter((contact) =>
      [contact.name, contact.phone, contact.email, contact.company]
        .filter(Boolean)
        .some((field) => field!.toLowerCase().includes(needle)),
    );
  }, [contacts, query]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, phone, company"
          aria-label="Search contacts"
          className="max-w-xs"
        />
        <span className="text-sm text-muted-foreground">
          {visible.length} of {contacts.length}
        </span>
        <div className="ml-auto">
          <NewContactDialog />
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No contacts yet. They are created automatically the first time someone messages your
          WhatsApp number.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Name
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Phone
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Company
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Email
                </th>
                <th scope="col" className="w-10 px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((contact) => (
                <tr key={contact.id} className="hover:bg-accent/50">
                  <td className="px-3 py-2 font-medium">{contact.name}</td>
                  <td className="px-3 py-2 text-muted-foreground">{contact.phone}</td>
                  <td className="px-3 py-2 text-muted-foreground">{contact.company ?? '—'}</td>
                  <td className="px-3 py-2 text-muted-foreground">{contact.email ?? '—'}</td>
                  <td className="px-3 py-2">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete ${contact.name}`}
                      onClick={() =>
                        startTransition(async () => {
                          await deleteContactAction(contact.id);
                        })
                      }
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function NewContactDialog() {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useFormState(async (prev: typeof EMPTY_RESULT, data: FormData) => {
    const result = await createContactAction(prev, data);
    if (result.ok) setOpen(false);
    return result;
  }, EMPTY_RESULT);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm">
          <Plus className="mr-1.5 size-4" aria-hidden="true" />
          New contact
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New contact</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="contact-phone">Phone number</Label>
            <Input id="contact-phone" name="phone" placeholder="+1 415 555 0100" required />
            <p className="text-xs text-muted-foreground">
              International format. WhatsApp addresses contacts by number, so this is the one
              required field.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact-name">Name</Label>
            <Input id="contact-name" name="name" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="contact-company">Company</Label>
              <Input id="contact-company" name="company" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contact-email">Email</Label>
              <Input id="contact-email" name="email" type="email" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact-notes">Notes</Label>
            <Textarea id="contact-notes" name="notes" rows={3} />
          </div>
          {!state.ok && state.message && (
            <p role="alert" className="text-sm text-destructive">
              {state.message}
            </p>
          )}
          <DialogFooter>
            <Button type="submit">Add contact</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
