import { ensureSeeded, platform } from '@app/lib/platform';
import { PageShell } from '@app/components/page-shell';
import { ContactsView } from '../components/contacts-view';
import { toContactVM } from '../crm-vm';

export const dynamic = 'force-dynamic';

/** Every WhatsApp contact the workspace knows, newest first. */
export default async function CrmContactsPage() {
  await ensureSeeded();
  const contacts = (await platform.crm.contacts.listContacts()).map(toContactVM);

  return (
    <PageShell title="Contacts" description="Everyone your team talks to on WhatsApp." width="wide">
      <ContactsView contacts={contacts} />
    </PageShell>
  );
}
