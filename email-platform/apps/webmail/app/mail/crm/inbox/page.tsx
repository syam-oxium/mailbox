import { platform, ensureSeeded } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { ConversationList } from '../components/conversation-list';
import { ThreadView } from '../components/thread-view';
import { loadConversations, toMessageVM } from '../crm-vm';
import type { MessageVM } from '../crm-lib';

export const dynamic = 'force-dynamic';

/**
 * The shared WhatsApp inbox. Two panes: the conversation queue and the selected thread. Selection
 * travels in the `?c=` query so a thread is linkable from the overview and from a notification.
 */
export default async function CrmInboxPage({ searchParams }: { searchParams: { c?: string } }) {
  await ensureSeeded();

  const conversations = await loadConversations();
  const selectedId =
    conversations.find((c) => c.id === searchParams.c)?.id ?? conversations[0]?.id ?? null;
  const selected = conversations.find((c) => c.id === selectedId) ?? null;

  let messages: MessageVM[] = [];
  if (selected) {
    messages = (await platform.crm.inbox.listMessages(selected.id)).map(toMessageVM);
  }

  return (
    <div className="flex h-full min-h-0">
      <ConversationList conversations={conversations} selectedId={selectedId} />
      <ThreadView
        conversation={selected}
        messages={messages}
        agentId={getActor()?.email ?? ''}
        whatsappConnected={platform.crm.whatsappConnected}
      />
    </div>
  );
}
