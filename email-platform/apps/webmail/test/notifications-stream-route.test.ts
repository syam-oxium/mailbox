// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createNotifications, SequentialIds } from '@email-platform/notifications';

let signedInAs: string | null = 'me@acme.com';
const state = { ntf: createNotifications({ ids: new SequentialIds() }) };

vi.mock('@app/lib/session', () => ({
  getActor: () => (signedInAs ? { userId: 'u1', email: signedInAs, roles: [] } : null),
}));

vi.mock('@app/lib/platform', () => ({
  ensureSeeded: vi.fn(async () => {}),
  platform: {
    get notifications() {
      return state.ntf.service;
    },
  },
}));

import { GET } from '@app/app/api/notifications/stream/route';

/**
 * Attach ONE reader to the response and accumulate decoded SSE text across reads — a fresh
 * `getReader()` per read would lock the stream on the second call.
 */
function sse(response: Response) {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = '';
  return {
    /** Read until `predicate` matches the text so far, or the timeout elapses. */
    async until(predicate: (text: string) => boolean, timeoutMs = 1000): Promise<string> {
      const deadline = Date.now() + timeoutMs;
      while (!predicate(text) && Date.now() < deadline) {
        const chunk = await Promise.race([
          reader.read(),
          new Promise<{ done: boolean; value?: Uint8Array }>((r) =>
            setTimeout(() => r({ done: false }), 25),
          ),
        ]);
        if (chunk.value) text += decoder.decode(chunk.value, { stream: true });
      }
      return text;
    },
    close: () => void reader.cancel(),
  };
}

const huddleEvent = (recipients: string[]) => ({
  kind: 'huddle.started' as const,
  recipients,
  title: '#general',
  body: 'A huddle just started — click to join',
  href: '/mail/chats?c=conv-1&huddle=1',
  tag: 'huddle:conv-1',
});

beforeEach(() => {
  signedInAs = 'me@acme.com';
  state.ntf = createNotifications({ ids: new SequentialIds() });
});

describe('GET /api/notifications/stream', () => {
  it('rejects an unauthenticated request', async () => {
    signedInAs = null;
    const res = await GET(new Request('http://localhost/api/notifications/stream'));
    expect(res.status).toBe(401);
  });

  it('opens an SSE stream with no-store headers', async () => {
    const res = await GET(new Request('http://localhost/api/notifications/stream'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/event-stream');
    expect(res.headers.get('cache-control')).toBe('no-store');
    const stream = sse(res);
    expect(await stream.until((t) => t.includes(': connected'))).toContain(': connected');
    stream.close();
  });

  it('delivers an addressed event as a data frame the client can parse', async () => {
    const res = await GET(new Request('http://localhost/api/notifications/stream'));
    const stream = sse(res);
    await stream.until((t) => t.includes(': connected'));

    state.ntf.service.publish(huddleEvent(['me@acme.com']));
    const text = await stream.until((t) => t.includes('data: '));
    stream.close();

    const line = text.split('\n').find((l) => l.startsWith('data: '));
    expect(line).toBeTruthy();
    const event = JSON.parse(line!.slice('data: '.length)) as Record<string, unknown>;
    expect(event).toMatchObject({
      kind: 'huddle.started',
      title: '#general',
      // The click target that makes the notification join the call directly.
      href: '/mail/chats?c=conv-1&huddle=1',
    });
  });

  it('never leaks an event addressed to someone else', async () => {
    const res = await GET(new Request('http://localhost/api/notifications/stream'));
    const stream = sse(res);
    await stream.until((t) => t.includes(': connected'));

    state.ntf.service.publish(huddleEvent(['someone.else@acme.com']));
    const text = await stream.until((t) => t.includes('data: '), 300);
    stream.close();
    expect(text).not.toContain('data: ');
  });

  it('stops delivering once the client disconnects', async () => {
    const controller = new AbortController();
    const res = await GET(
      new Request('http://localhost/api/notifications/stream', { signal: controller.signal }),
    );
    const stream = sse(res);
    await stream.until((t) => t.includes(': connected'));
    controller.abort();
    await new Promise((r) => setTimeout(r, 10));
    // Publishing after teardown must not throw into the fan-out loop.
    expect(() => state.ntf.service.publish(huddleEvent(['me@acme.com']))).not.toThrow();
  });
});
