export * from './domain/conversation';
export * from './domain/sidebar-section';
export * from './domain/events';
export * from './application/chat-service';
export type {
  ChatRepo,
  ChatRealtime,
  Clock,
  IdGenerator,
  ListMessagesOptions,
  PresenceStore,
} from './ports/outbound/repositories';
export {
  SystemClock,
  SequentialIds,
  RandomIds,
  InMemoryChatRepo,
  InProcessChatRealtime,
  InMemoryPresenceStore,
  PRESENCE_TTL_MS,
} from './adapters/outbound/in-memory';
export { FileChatRepo } from './adapters/outbound/file-store';

import { ChatService, type ChatDeps } from './application/chat-service';
import {
  SystemClock,
  SequentialIds,
  InMemoryChatRepo,
  InProcessChatRealtime,
  InMemoryPresenceStore,
} from './adapters/outbound/in-memory';

export function createChat(overrides: Partial<ChatDeps> = {}): {
  service: ChatService;
  repo: ChatDeps['repo'];
  realtime: ChatDeps['realtime'];
  presence: ChatDeps['presence'];
} {
  const repo = overrides.repo ?? new InMemoryChatRepo();
  const realtime = overrides.realtime ?? new InProcessChatRealtime();
  const clock = overrides.clock ?? new SystemClock();
  const presence = overrides.presence ?? new InMemoryPresenceStore(clock);
  const deps: ChatDeps = {
    repo,
    realtime,
    clock,
    ids: overrides.ids ?? new SequentialIds(),
    presence,
  };
  return { service: new ChatService(deps), repo, realtime, presence };
}
