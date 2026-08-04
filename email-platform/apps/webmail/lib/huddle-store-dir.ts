/**
 * Resolve the directory webmail's FileHuddleRepo reads from. The huddle-sfu gateway is the SOLE
 * writer of huddles.json and its contract is `HUDDLE_STORE_DIR` (gateway.ts), so when that env var
 * is set webmail MUST read the same directory — the compose deployment sets it on BOTH containers
 * over the shared /data volume. Without it, fall back to co-locating with the chat store
 * (<chatStoreDir>/huddle — a huddle is a facet of a Conversation), and with neither the caller
 * falls back to an in-memory repo (demo/local).
 */
export function resolveHuddleStoreDir(
  huddleStoreDirEnv: string | undefined,
  chatStoreDir: string | undefined,
): string | undefined {
  return huddleStoreDirEnv?.trim() || (chatStoreDir ? `${chatStoreDir}/huddle` : undefined);
}
