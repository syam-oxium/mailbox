import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * A signed, short-lived handle the chat upload route hands back and the send action redeems. This is
 * the airtight fix for the reverted confused-deputy blob-read: the client NEVER receives or supplies a
 * raw `storageKey`. It gets an opaque HMAC-signed token binding the minted blob key to the exact
 * (conversationId, uploader) it was uploaded for. `sendChatMessage` rebuilds the stored attachment from
 * the VERIFIED claims — so a chat member physically cannot name a mail (or any other) blob key they did
 * not upload here, regardless of key entropy or knowledge.
 *
 * The secret MUST come from `CHAT_ATTACHMENT_TOKEN_SECRET` in any real deployment. Next.js bundles the
 * upload route handler and the `sendChatMessage` server-action SEPARATELY, so a module-level random key
 * would differ between them — the token minted by the upload route would never verify in the send action
 * and attachments would silently never send. The `randomBytes` fallback exists ONLY so `next dev` and
 * unit tests work without configuration; production compose sets the env value (see docker-compose.yml).
 */
const ENV_SECRET = process.env.CHAT_ATTACHMENT_TOKEN_SECRET;
const SECRET = ENV_SECRET ? Buffer.from(ENV_SECRET, 'utf8') : randomBytes(32);

/** 30 minutes: long enough to compose a message, short enough to bound token replay. */
const TTL_MS = 30 * 60 * 1000;

/** The claims bound into an upload token — every security-relevant fact is signed, never client-set. */
export interface UploadTokenClaims {
  /** The server-minted blob-store key (`att_...`). */
  storageKey: string;
  /** The conversation the upload was authorized for (must match the send target). */
  conversationId: string;
  /** Normalized uploader email (must match the sender at send time). */
  uploader: string;
  filename: string;
  contentType: string;
  size: number;
  /** Expiry (ms epoch). */
  exp: number;
}

/** Sign a token for a freshly-stored blob. `now` is injected (ms epoch) so the caller owns the clock. */
export function signUploadToken(claims: Omit<UploadTokenClaims, 'exp'>, now: number): string {
  const full: UploadTokenClaims = { ...claims, exp: now + TTL_MS };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

/**
 * Verify a token and return its claims, or `null` when the signature is invalid, the shape is wrong, or
 * it has expired. Uses a constant-time comparison so a bad signature leaks no timing signal.
 */
export function verifyUploadToken(token: string, now: number): UploadTokenClaims | null {
  if (typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let claims: UploadTokenClaims;
  try {
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as UploadTokenClaims;
  } catch {
    return null;
  }
  if (
    typeof claims.storageKey !== 'string' ||
    typeof claims.conversationId !== 'string' ||
    typeof claims.uploader !== 'string' ||
    typeof claims.size !== 'number' ||
    typeof claims.exp !== 'number' ||
    claims.exp < now
  ) {
    return null;
  }
  return claims;
}
