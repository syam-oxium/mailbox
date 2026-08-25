import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  canSee,
  normalizeConversation,
  normalizeEmail,
  normalizeMessage,
  type Conversation,
  type ChatMessage,
  type UserConversationState,
} from '../../domain/conversation';
import { normalizeSidebarSection, type SidebarSection } from '../../domain/sidebar-section';
import type { ChatRepo, ListMessagesOptions } from '../../ports/outbound/repositories';

/** One on-disk row of chat-sidebar-sections.json: a user's whole custom-section list, keyed by email. */
interface SidebarSectionsRow {
  userEmail: string;
  sections: SidebarSection[];
}

/** Bumped when the on-disk shape gains a field a future backfill would need to reason about. */
const CHAT_STORE_VERSION = 2;

const byCreatedAtThenId = (a: ChatMessage, b: ChatMessage): number =>
  a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/**
 * Durable, mtime-aware keyed JSON store: an in-memory Map hydrated from a file, written through
 * (serialized, atomic temp+rename, 0600). Reads re-hydrate when the file's mtime changes, so a
 * SEPARATE process that only reads sees writes made by another process without a restart. Single
 * writer per file is assumed. Mirrors identity-directory's / tasks' JsonKeyedStore. Conversation and
 * ChatMessage carry ISO-string timestamps (no Date fields), so no (de)serialize hooks are needed.
 */
class JsonKeyedStore<T> {
  private cache: Map<string, T> | null = null;
  private mtimeMs = -1;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly keyOf: (item: T) => string,
  ) {}

  private async load(): Promise<Map<string, T>> {
    let stat: Awaited<ReturnType<typeof fs.stat>>;
    try {
      stat = await fs.stat(this.filePath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        // The file genuinely does not exist yet (fresh install) — an empty store is correct.
        this.cache = this.cache ?? new Map();
        return this.cache;
      }
      // Any OTHER stat failure (EACCES, EIO, …) must NOT be treated as "empty store" — fail loud.
      throw err;
    }
    if (this.cache && stat.mtimeMs === this.mtimeMs) return this.cache;
    // Reads below (EACCES) or a corrupt/partial file (SyntaxError) also propagate for the same reason.
    const raw = await fs.readFile(this.filePath, 'utf8');
    const list: unknown = JSON.parse(raw);
    const map = new Map<string, T>();
    if (Array.isArray(list)) for (const it of list as T[]) map.set(this.keyOf(it), it);
    this.cache = map;
    this.mtimeMs = stat.mtimeMs;
    return this.cache;
  }

  private persist(map: Map<string, T>): Promise<void> {
    const write = this.writeChain.then(async () => {
      await fs.mkdir(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify([...map.values()], null, 2), { mode: 0o600 });
      await fs.rename(tmp, this.filePath);
      this.mtimeMs = (await fs.stat(this.filePath)).mtimeMs;
    });
    // Keep the chain SETTLED-OK. `.then` on a REJECTED promise skips its callback entirely, so a
    // single failed write (a full disk, a transient EACCES) would turn every subsequent write on
    // this instance into a silent no-op for the rest of the process's lifetime — the user keeps
    // working and nothing is ever persisted again. Swallowing the rejection HERE only affects
    // sequencing; the caller still receives the real failure through `write`.
    this.writeChain = write.then(
      () => undefined,
      () => undefined,
    );
    return write;
  }

  async put(item: T): Promise<void> {
    const map = await this.load();
    map.set(this.keyOf(item), item);
    await this.persist(map);
  }
  async byKey(key: string): Promise<T | null> {
    return (await this.load()).get(key) ?? null;
  }
  async values(): Promise<T[]> {
    return [...(await this.load()).values()];
  }
  /** Remove every entry matching `predicate` (item, key), persisting once. No-op when nothing matches. */
  async deleteWhere(predicate: (item: T, key: string) => boolean): Promise<void> {
    const map = await this.load();
    let removed = false;
    for (const [key, item] of map) {
      if (predicate(item, key)) {
        map.delete(key);
        removed = true;
      }
    }
    if (removed) await this.persist(map);
  }
}

/**
 * Durable ChatRepo. JSON files per store dir: <dir>/chat-conversations.json (keyed by conversation
 * id), <dir>/chat-messages.json (keyed by message id), <dir>/chat-user-state.json (keyed by
 * `${email}|${conversationId}`), <dir>/chat-sidebar-sections.json (a user's whole custom-section list,
 * keyed by normalized email), and a <dir>/chat-store-version.json sentinel ({ version: 2 })
 * written on first load so a real backfill can be gated later. listConversations filters by
 * visibility and listMessages filters + sorts in memory. Legacy rows (missing the NEW optional
 * fields) are upgraded on read via normalizeConversation/normalizeMessage, so old JSON keeps loading.
 * Survives a restart and is observable across processes via the mtime-aware reload.
 */
export class FileChatRepo implements ChatRepo {
  private readonly conversations: JsonKeyedStore<Conversation>;
  private readonly messages: JsonKeyedStore<ChatMessage>;
  private readonly userStates: JsonKeyedStore<UserConversationState>;
  private readonly sidebarSections: JsonKeyedStore<SidebarSectionsRow>;
  private readonly versionPath: string;
  private versionEnsured: Promise<void> | null = null;

  constructor(dir: string) {
    this.conversations = new JsonKeyedStore(join(dir, 'chat-conversations.json'), (c) => c.id);
    this.messages = new JsonKeyedStore(join(dir, 'chat-messages.json'), (m) => m.id);
    this.userStates = new JsonKeyedStore(
      join(dir, 'chat-user-state.json'),
      (s) => `${normalizeEmail(s.userEmail)}|${s.conversationId}`,
    );
    this.sidebarSections = new JsonKeyedStore(join(dir, 'chat-sidebar-sections.json'), (row) =>
      normalizeEmail(row.userEmail),
    );
    this.versionPath = join(dir, 'chat-store-version.json');
  }

  /** Write the { version } sentinel once per process if it does not already exist. Idempotent. */
  private ensureVersion(): Promise<void> {
    if (this.versionEnsured) return this.versionEnsured;
    this.versionEnsured = (async () => {
      try {
        await fs.stat(this.versionPath);
        return; // Sentinel already present — nothing to do.
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
      }
      await fs.mkdir(dirname(this.versionPath), { recursive: true });
      const tmp = `${this.versionPath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify({ version: CHAT_STORE_VERSION }, null, 2), {
        mode: 0o600,
      });
      await fs.rename(tmp, this.versionPath);
    })();
    return this.versionEnsured;
  }

  async saveConversation(conversation: Conversation): Promise<void> {
    await this.ensureVersion();
    return this.conversations.put(conversation);
  }
  async getConversation(id: string): Promise<Conversation | null> {
    const raw = await this.conversations.byKey(id);
    return raw ? normalizeConversation(raw) : null;
  }
  async deleteConversation(id: string): Promise<void> {
    await this.ensureVersion();
    // Remove the conversation, its whole message history, and every user's state for it (the
    // user-state key is `${email}|${conversationId}`). Each store persists once.
    await this.conversations.deleteWhere((c) => c.id === id);
    await this.messages.deleteWhere((m) => m.conversationId === id);
    await this.userStates.deleteWhere((_s, key) => key.endsWith(`|${id}`));
  }
  async listConversations(userEmail: string): Promise<Conversation[]> {
    return (await this.conversations.values())
      .map(normalizeConversation)
      .filter((c) => canSee(c, userEmail));
  }
  async saveMessage(message: ChatMessage): Promise<void> {
    await this.ensureVersion();
    return this.messages.put(message);
  }
  async getMessage(id: string): Promise<ChatMessage | null> {
    const raw = await this.messages.byKey(id);
    return raw ? normalizeMessage(raw) : null;
  }
  async listMessages(
    conversationId: string,
    limit?: number,
    opts?: ListMessagesOptions,
  ): Promise<ChatMessage[]> {
    const all = (await this.messages.values())
      .map(normalizeMessage)
      .filter((m) => m.conversationId === conversationId)
      .filter((m) => (opts?.topLevelOnly ? !m.threadParentId : true))
      .sort(byCreatedAtThenId);
    return limit != null && limit >= 0 ? all.slice(-limit) : all;
  }
  async listThread(parentId: string, limit?: number): Promise<ChatMessage[]> {
    const all = (await this.messages.values())
      .map(normalizeMessage)
      .filter((m) => m.threadParentId === parentId)
      .sort(byCreatedAtThenId);
    return limit != null && limit >= 0 ? all.slice(-limit) : all;
  }

  async getUserState(email: string, conversationId: string): Promise<UserConversationState | null> {
    return this.userStates.byKey(`${normalizeEmail(email)}|${conversationId}`);
  }
  async saveUserState(state: UserConversationState): Promise<void> {
    await this.ensureVersion();
    return this.userStates.put(state);
  }
  async listUserStates(email: string): Promise<UserConversationState[]> {
    const me = normalizeEmail(email);
    return (await this.userStates.values()).filter((s) => normalizeEmail(s.userEmail) === me);
  }

  async listSidebarSections(email: string): Promise<SidebarSection[]> {
    const row = await this.sidebarSections.byKey(normalizeEmail(email));
    // Legacy rows (missing the NEW `collapsed` key) upgrade on read via normalizeSidebarSection.
    return (row?.sections ?? []).map(normalizeSidebarSection);
  }
  async saveSidebarSections(email: string, sections: SidebarSection[]): Promise<void> {
    await this.ensureVersion();
    return this.sidebarSections.put({ userEmail: normalizeEmail(email), sections });
  }
}
