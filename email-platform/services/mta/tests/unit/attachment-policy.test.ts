import { describe, it, expect } from 'vitest';
import {
  planOutboundAttachments,
  acceptsInbound,
  encodedSize,
  MB,
  SEND_LIMIT_BYTES,
  RECEIVE_LIMIT_BYTES,
} from '../../src/index';

describe('attachment size handling (SYS-NFR-003)', () => {
  it('accounts for ~33% encoding overhead', () => {
    expect(encodedSize(MB)).toBe(Math.ceil(MB * 1.33));
  });

  it('keeps small attachments inline', () => {
    const [action] = planOutboundAttachments([{ filename: 'a.pdf', bytes: 5 * MB }]);
    expect(action!.kind).toBe('inline');
  });

  it('auto-converts oversized attachments to a link instead of bouncing', () => {
    // 20 MB raw → ~26.6 MB encoded → over the 25 MB send limit.
    const action = planOutboundAttachments([{ filename: 'big.zip', bytes: 20 * MB }])[0]!;
    expect(action.kind).toBe('convert-to-link');
    if (action.kind === 'convert-to-link') expect(action.reason).toMatch(/link/i);
  });

  it('rejects empty attachments', () => {
    const [action] = planOutboundAttachments([{ filename: 'x', bytes: 0 }]);
    expect(action!.kind).toBe('reject');
  });

  it('enforces a 50 MB inbound receive limit', () => {
    expect(acceptsInbound(RECEIVE_LIMIT_BYTES)).toBe(true);
    expect(acceptsInbound(RECEIVE_LIMIT_BYTES + 1)).toBe(false);
  });

  it('exposes the documented limits', () => {
    expect(SEND_LIMIT_BYTES).toBe(25 * MB);
    expect(RECEIVE_LIMIT_BYTES).toBe(50 * MB);
  });
});
