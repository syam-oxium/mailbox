import { describe, it, expect, vi, beforeEach } from 'vitest';

// sendMail / submitReply must sanitize the rich-text body before it reaches the mailbox service
// (defense in depth — the same guarantee the reader relies on at render time).

const sendComposed = vi.fn(async (_input: { body: string }) => ({ id: 'sent-1' }));
const reply = vi.fn(async (_id: string, _input: { body: string }) => ({ id: 'sent-2' }));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@app/lib/session', () => ({ getActor: () => ({ email: 'me@acme.com' }) }));
vi.mock('@app/lib/platform', () => ({
  platform: {
    mailbox: {
      sendComposed: (input: { body: string }) => sendComposed(input),
      reply: (id: string, input: { body: string }) => reply(id, input),
    },
    blobs: { put: vi.fn(), delete: vi.fn(async () => {}) },
  },
}));

import { sendMail, submitReply } from '@app/lib/mail-actions';

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, v);
  return fd;
}

const MALICIOUS =
  '<p onmouseover="alert(1)">Hi<img src="javascript:alert(2)" onerror="steal()"></p><script>evil()</script><span style="position: fixed; color: red">x</span>';

describe('mail-actions sanitizes the compose body (UI-RISK-07)', () => {
  beforeEach(() => {
    sendComposed.mockClear();
    reply.mockClear();
  });

  it('sendMail strips scripts/handlers/js-urls but keeps allowed styling', async () => {
    await sendMail({ ok: false }, form({ to: 'x@y.com', subject: 'Hi', body: MALICIOUS }));
    expect(sendComposed).toHaveBeenCalledTimes(1);
    const body = sendComposed.mock.calls[0]![0].body;
    expect(body).not.toContain('<script');
    expect(body).not.toContain('onmouseover');
    expect(body).not.toContain('onerror');
    expect(body).not.toContain('javascript:');
    expect(body).not.toContain('position');
    expect(body).toContain('color: red'); // allowed inline style survives
  });

  it('submitReply sanitizes the reply body too', async () => {
    await submitReply(
      { ok: false },
      form({ messageId: 'm1', to: 'x@y.com', subject: 'Re: Hi', body: MALICIOUS }),
    );
    expect(reply).toHaveBeenCalledTimes(1);
    const body = reply.mock.calls[0]![1].body;
    expect(body).not.toContain('<script');
    expect(body).not.toContain('onerror');
    expect(body).not.toContain('javascript:');
  });
});
