import { describe, it, expect } from 'vitest';
import { evaluateBec, isLookalikeDomain, BEC_ENGINE_DECISION } from '../../src/domain/bec';

describe('anti-BEC engine (SYS-INB-008)', () => {
  it('detects look-alike (cousin) domains', () => {
    expect(isLookalikeDomain('acne.com', 'acme.com')).toBe(true);
    expect(isLookalikeDomain('acme.com', 'acme.com')).toBe(false);
    expect(isLookalikeDomain('totally-different.com', 'acme.com')).toBe(false);
  });

  it('scores executive impersonation + urgent financial language as high risk', () => {
    const verdict = evaluateBec({
      fromDisplayName: 'Jane CEO',
      fromDomain: 'gmail.com',
      replyToDomain: 'attacker.com',
      subject: 'Urgent payment needed',
      body: 'Please wire transfer to update bank details immediately.',
      knownExecutives: ['Jane CEO'],
      ownDomain: 'acme.com',
    });
    expect(verdict.risk).toBe('high');
    expect(verdict.reasons.length).toBeGreaterThanOrEqual(3);
  });

  it('treats normal internal mail as low risk', () => {
    const verdict = evaluateBec({
      fromDisplayName: 'Bob',
      fromDomain: 'acme.com',
      subject: 'Lunch?',
      body: 'Want to grab lunch today?',
      knownExecutives: ['Jane CEO'],
      ownDomain: 'acme.com',
    });
    expect(verdict.risk).toBe('low');
  });

  it('records the decision to use the built-in engine with rationale', () => {
    expect(BEC_ENGINE_DECISION.engine).toBe('built-in');
    expect(BEC_ENGINE_DECISION.rationale).toMatch(/third-party/);
  });
});
