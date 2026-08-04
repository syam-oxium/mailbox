/**
 * Test stub for the `server-only` marker import. In the Next build the real module (aliased by the
 * framework) throws when a client bundle pulls in server code; in vitest (jsdom, no Next runtime)
 * the marker is meaningless, so it resolves to this empty module instead.
 */
export {};
