import type { CrmService } from '@email-platform/crm';

/**
 * DEMO-only seed for the WhatsApp CRM (CAP-CRM): a handful of contacts with live conversations, a
 * sales pipeline and deals across its stages, so the module opens populated on a fresh install.
 * Idempotent — skipped once any contact exists, which also means a real inbound message arriving
 * before anyone opens the page wins and no demo data is written over it.
 *
 * Timestamps are relative to now, keeping every thread inside Meta's 24-hour reply window (outside
 * it the composer is disabled).
 */
export async function seedDemoCrm(crm: CrmService): Promise<void> {
  if ((await crm.contacts.listContacts()).length > 0) return;

  const minutesAgo = (minutes: number): string =>
    new Date(Date.now() - minutes * 60_000).toISOString();

  // Customer messages only: an outbound reply would have to go through the gateway, which is
  // unconfigured on a fresh install. Threads therefore open unread, which is the realistic state.
  const conversations: {
    phone: string;
    name: string;
    company?: string;
    messages: { text: string; minutesAgo: number }[];
  }[] = [
    {
      phone: '+14155550142',
      name: 'Priya Raman',
      company: 'Northwind Trading',
      messages: [
        { text: 'Hi! Is the 20-seat plan still available?', minutesAgo: 55 },
        { text: 'Perfect. Can you send the quote?', minutesAgo: 12 },
      ],
    },
    {
      phone: '+442071838750',
      name: 'Tom Whitfield',
      company: 'Bramble & Co',
      messages: [{ text: 'The invoice from last month looks wrong.', minutesAgo: 260 }],
    },
    {
      phone: '+919845012345',
      name: 'Ananya Iyer',
      messages: [{ text: 'Do you ship to Bengaluru?', minutesAgo: 90 }],
    },
  ];

  const contactIds: string[] = [];
  for (const thread of conversations) {
    // Seed through receiveEvents so each thread gets its unread count and service-window stamp.
    for (const [index, message] of thread.messages.entries()) {
      await crm.inbox.receiveEvents([
        {
          kind: 'message',
          waMessageId: `seed-${thread.phone}-${index}`,
          phoneNumberId: 'demo',
          from: thread.phone.replace(/\D/g, ''),
          profileName: thread.name,
          occurredAt: minutesAgo(message.minutesAgo),
          contentType: 'text',
          contentText: message.text,
        },
      ]);
    }
    const contact = await crm.contacts.findByPhone(thread.phone);
    if (!contact) continue;
    contactIds.push(contact.id);
    if (thread.company) await crm.contacts.updateContact(contact.id, { company: thread.company });
  }

  const pipeline = await crm.pipelines.createPipeline('Sales', 'USD');
  const stages = await crm.pipelines.listStages(pipeline.id);
  const deals = [
    { title: 'Northwind — 20 seats', valueMinor: 12_000_00, stage: 2 },
    { title: 'Bramble renewal', valueMinor: 4_500_00, stage: 3 },
    { title: 'Iyer trial', valueMinor: 900_00, stage: 0 },
  ];
  for (const [index, deal] of deals.entries()) {
    await crm.pipelines.createDeal({
      pipelineId: pipeline.id,
      stageId: stages[deal.stage]?.id,
      contactId: contactIds[index] ?? null,
      title: deal.title,
      valueMinor: deal.valueMinor,
    });
  }
}
