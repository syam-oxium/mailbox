import type { Huddle } from '../../domain/huddle';
import type { Meeting } from '../../domain/meeting';
import type { HuddleSignalEnvelope } from '../../domain/signal';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

/**
 * Persistence for huddle records (huddle plan §3). `activeForConversation` is an O(1) lookup ("is
 * there a live huddle here?") backed by an `activeByConversation` index in the adapters. The default
 * adapters are in-memory (tests) and a file store (`/data/huddle/huddles.json`); Postgres is a swap.
 */
export interface HuddleRepo {
  save(h: Huddle): Promise<void>;
  get(id: string): Promise<Huddle | null>;
  activeForConversation(conversationId: string): Promise<Huddle | null>;
}

/**
 * Persistence for standalone meetings (Meet-style rooms independent of chat). Keyed by the human
 * join `code` — the shareable-link credential. `list` returns everything (the store is small and the
 * caller filters/sorts); webmail is the sole writer, the gateway never touches meetings.
 */
export interface MeetingRepo {
  save(meeting: Meeting): Promise<void>;
  getByCode(code: string): Promise<Meeting | null>;
  list(): Promise<Meeting[]>;
}

/**
 * Realtime fan-out for huddle roster/lifecycle (huddle plan §3). `publish` emits a typed signal
 * envelope to every current subscriber in this process; `subscribe` registers a listener and returns
 * an unsubscribe function. M0 uses an in-process EventEmitter adapter; a NATS adapter (master §4.2)
 * is a drop-in swap when the SFU scales past one process.
 */
export interface HuddleRealtime {
  publish(event: HuddleSignalEnvelope): void;
  subscribe(listener: (event: HuddleSignalEnvelope) => void): () => void;
}

/**
 * The "post a system message" side-effect is an INJECTED port (huddle plan §5.1) so the huddle
 * service stays pure/testable. `postSystemMessage` posts the "🎧 Huddle started" / "Huddle ended"
 * ChatMessage into the conversation and returns its message id. The M0 adapter is a signed internal
 * HTTP call into webmail (→ `platform.chat.sendMessage`); NATS request/reply is the later seam.
 */
export interface ChatBridge {
  postSystemMessage(conversationId: string, body: string): Promise<string>;
}

/**
 * The authorization seam — reuses chat's single `canSee(conversation, userEmail)` invariant
 * (master §4.9) without importing the chat service. The webmail wiring implements this by delegating
 * to `platform.chat`; tests supply a fake. Kept as a port so `services/huddle` never depends on
 * `services/chat` internals (dependency-cruiser `no-cross-service-internals`).
 */
export interface Authz {
  /** Whether `userEmail` may see (and therefore huddle in) `conversationId`. */
  canSee(conversationId: string, userEmail: string): Promise<boolean>;
}
