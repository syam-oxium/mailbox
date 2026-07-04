/**
 * The SFU-side `ChatBridge` adapter (huddle plan §5.1, §5.6). `HuddleService` posts the
 * "🎧 Huddle started" / "Huddle ended" system messages through an injected `ChatBridge` port so the
 * domain stays pure; in the SFU process that port is a SIGNED internal HTTP call back into webmail
 * (which owns the mailbox writer). The call carries a shared secret (`HUDDLE_CHAT_BRIDGE_SECRET`) in
 * a header so the secret-gated `/api/huddle/system-message` route can authenticate it. NATS
 * request/reply is the documented later swap; the port shape does not change.
 */
import type { ChatBridge } from '@email-platform/huddle';

/** Header carrying the shared secret — mirrors the inbound daemon's `x-inbound-secret` convention. */
const BRIDGE_SECRET_HEADER = 'x-huddle-bridge-secret';

/** The path appended to `WEBMAIL_INTERNAL_URL` to reach the secret-gated system-message route. */
const SYSTEM_MESSAGE_PATH = '/api/huddle/system-message';

export interface HttpChatBridgeConfig {
  /** Base URL of the webmail service, e.g. `http://webmail:3000` (no trailing slash needed). */
  webmailInternalUrl: string;
  /** Shared secret proving this call came from the SFU (`HUDDLE_CHAT_BRIDGE_SECRET`). */
  bridgeSecret: string;
  /** Injectable fetch for tests; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
}

/** The `{ id }` envelope webmail returns after posting the system message. */
interface SystemMessageResponse {
  id: string;
}

/**
 * A `ChatBridge` that POSTs `{ conversationId, body }` to webmail's internal system-message route
 * with the shared secret header, and returns the new message id. Fails LOUD on a non-2xx or a
 * response missing `id` — a huddle's thread-root/end message must not silently vanish.
 */
export class HttpChatBridge implements ChatBridge {
  private readonly url: string;
  private readonly secret: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: HttpChatBridgeConfig) {
    this.url = `${config.webmailInternalUrl.replace(/\/+$/, '')}${SYSTEM_MESSAGE_PATH}`;
    this.secret = config.bridgeSecret;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  async postSystemMessage(conversationId: string, body: string): Promise<string> {
    const res = await this.fetchImpl(this.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [BRIDGE_SECRET_HEADER]: this.secret,
      },
      body: JSON.stringify({ conversationId, body }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`huddle system-message post failed: ${res.status} ${detail}`);
    }
    const data = (await res.json()) as SystemMessageResponse;
    if (!data || typeof data.id !== 'string' || data.id.length === 0) {
      throw new Error('huddle system-message post returned no message id');
    }
    return data.id;
  }
}

export { BRIDGE_SECRET_HEADER, SYSTEM_MESSAGE_PATH };
