import { describe, expect, it } from 'vitest';
import { validateSubmission, type SubmissionPolicy } from '../../src/domain/submission';

const policy: SubmissionPolicy = {
  recipientsPerMessageCap: 3,
  maxMessageBytes: 1000,
  enforceFromAlignment: true,
};

describe('validateSubmission (SYS-PROTO-001)', () => {
  it('accepts an aligned, in-cap submission', () => {
    const result = validateSubmission(
      {
        authenticatedUser: 'alice@acme.com',
        from: 'alice@acme.com',
        to: ['bob@example.com'],
        sizeBytes: 512,
      },
      policy,
    );
    expect(result.ok).toBe(true);
  });

  it('rejects a spoofed From domain', () => {
    const result = validateSubmission(
      {
        authenticatedUser: 'alice@acme.com',
        from: 'ceo@bank.com',
        to: ['bob@example.com'],
        sizeBytes: 100,
      },
      policy,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toMatch(/not aligned/);
  });

  it('rejects too many recipients', () => {
    const result = validateSubmission(
      {
        authenticatedUser: 'alice@acme.com',
        from: 'alice@acme.com',
        to: ['a@x.com', 'b@x.com', 'c@x.com', 'd@x.com'],
        sizeBytes: 100,
      },
      policy,
    );
    expect(result.ok).toBe(false);
  });

  it('rejects an oversized message', () => {
    const result = validateSubmission(
      {
        authenticatedUser: 'alice@acme.com',
        from: 'alice@acme.com',
        to: ['bob@example.com'],
        sizeBytes: 1001,
      },
      policy,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toMatch(/size/);
  });

  it('rejects a malformed recipient', () => {
    const result = validateSubmission(
      {
        authenticatedUser: 'alice@acme.com',
        from: 'alice@acme.com',
        to: ['not-an-address'],
        sizeBytes: 100,
      },
      policy,
    );
    expect(result.ok).toBe(false);
  });
});
