export * from './domain/huddle';
export * from './domain/meeting';
export * from './domain/signal';
export * from './domain/ticket';
export { HuddleService, type HuddleDeps } from './application/huddle-service';
export type {
  HuddleRepo,
  HuddleRealtime,
  ChatBridge,
  Authz,
  Clock,
  IdGenerator,
  MeetingRepo,
} from './ports/outbound/repositories';
export {
  SystemClock,
  SequentialIds,
  InMemoryHuddleRepo,
  InMemoryMeetingRepo,
  InProcessHuddleRealtime,
  InMemoryChatBridge,
} from './adapters/outbound/in-memory';
export { FileHuddleRepo, FileMeetingRepo } from './adapters/outbound/file-store';
export { signTicket, verifyTicket } from './adapters/outbound/ticket-crypto';
export { generateMeetingCode, generateGuestId } from './adapters/outbound/meeting-code';

import { HuddleService, type HuddleDeps } from './application/huddle-service';
import {
  SystemClock,
  SequentialIds,
  InMemoryHuddleRepo,
  InProcessHuddleRealtime,
  InMemoryChatBridge,
} from './adapters/outbound/in-memory';

/**
 * Wire a HuddleService with in-memory defaults (huddle plan §5.1). Any dependency can be overridden —
 * webmail passes a `FileHuddleRepo` + a real `ChatBridge`; tests pass a fake clock/ids + the in-memory
 * ChatBridge. Returns the service plus the concrete repo/realtime so callers can read/subscribe.
 */
export function createHuddle(overrides: Partial<HuddleDeps> = {}): {
  service: HuddleService;
  repo: HuddleDeps['repo'];
  realtime: HuddleDeps['realtime'];
  chat: HuddleDeps['chat'];
} {
  const repo = overrides.repo ?? new InMemoryHuddleRepo();
  const realtime = overrides.realtime ?? new InProcessHuddleRealtime();
  const chat = overrides.chat ?? new InMemoryChatBridge();
  const deps: HuddleDeps = {
    repo,
    realtime,
    chat,
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new SequentialIds(),
  };
  return { service: new HuddleService(deps), repo, realtime, chat };
}
