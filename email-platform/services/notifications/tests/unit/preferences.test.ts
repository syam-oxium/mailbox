import { describe, it, expect } from 'vitest';
import {
  defaultPrefs,
  mayPromptOnLogin,
  normalizePrefs,
  withCategories,
  withChoice,
} from '../../src/domain/preferences';

const NOW = new Date('2026-08-24T10:00:00.000Z');
const LATER = new Date('2026-08-24T11:00:00.000Z');
/** Epoch ms of a login that began BEFORE / AFTER the answers above. */
const LOGIN_BEFORE = new Date('2026-08-24T09:00:00.000Z').getTime();
const LOGIN_AFTER = new Date('2026-08-24T12:00:00.000Z').getTime();

describe('notification preferences', () => {
  it('a brand-new user is unset, all categories on, and gets prompted', () => {
    const prefs = defaultPrefs('Me@Acme.com', NOW);
    expect(prefs.email).toBe('me@acme.com'); // normalized key
    expect(prefs.promptState).toBe('unset');
    expect(prefs.categories).toEqual({ mail: true, huddle: true });
    expect(mayPromptOnLogin(prefs, LOGIN_AFTER)).toBe(true);
  });

  it('"Not now" lasts the whole login, then the prompt returns on the NEXT login', () => {
    const dismissed = withChoice(defaultPrefs('me@acme.com', NOW), 'dismissed', LATER);
    expect(dismissed.promptState).toBe('dismissed');
    // Same session it was dismissed in (login started before the answer): stay closed, so a page
    // reload does not re-open it.
    expect(mayPromptOnLogin(dismissed, LOGIN_BEFORE)).toBe(false);
    // A later login: ask again.
    expect(mayPromptOnLogin(dismissed, LOGIN_AFTER)).toBe(true);
  });

  it('"Don\'t ask again" suppresses the prompt permanently', () => {
    const never = withChoice(defaultPrefs('me@acme.com', NOW), 'never', LATER);
    expect(never.promptState).toBe('never');
    expect(mayPromptOnLogin(never, LOGIN_BEFORE)).toBe(false);
    expect(mayPromptOnLogin(never, LOGIN_AFTER)).toBe(false); // every future login too
  });

  it('after enabling, the server still permits prompting so a REVOKED browser permission re-asks', () => {
    // `enabled` is not a server-side suppression: only 'never' is. Once a user has enabled
    // notifications the live browser permission decides whether the prompt renders, so a user who
    // later revokes permission in their browser is asked again instead of silently getting nothing.
    const enabled = withChoice(defaultPrefs('me@acme.com', NOW), 'enabled', LATER);
    expect(enabled.promptState).toBe('enabled');
    expect(mayPromptOnLogin(enabled, LOGIN_BEFORE)).toBe(false); // not re-asked this session
    expect(mayPromptOnLogin(enabled, LOGIN_AFTER)).toBe(true);
  });

  it('choices and category patches never mutate the input', () => {
    const base = defaultPrefs('me@acme.com', NOW);
    const changed = withCategories(withChoice(base, 'never', LATER), { mail: false }, LATER);
    expect(base.promptState).toBe('unset');
    expect(base.categories.mail).toBe(true);
    expect(changed.categories).toEqual({ mail: false, huddle: true });
    expect(changed.updatedAt).toBe(LATER.toISOString());
  });

  it('an unreadable updatedAt falls back to ASKING, never to permanent silence', () => {
    const corrupt = { ...withChoice(defaultPrefs('me@acme.com', NOW), 'dismissed', LATER) };
    corrupt.updatedAt = 'not-a-date';
    expect(mayPromptOnLogin(corrupt, LOGIN_BEFORE)).toBe(true);
    // ...but an explicit "never" is still honoured, corrupt timestamp or not.
    expect(mayPromptOnLogin({ ...corrupt, promptState: 'never' }, LOGIN_BEFORE)).toBe(false);
  });

  it('a corrupt or legacy stored row is coerced, never thrown on', () => {
    const coerced = normalizePrefs(
      { email: 'ME@acme.com', promptState: 'bogus' as never, categories: undefined },
      NOW,
    );
    expect(coerced.email).toBe('me@acme.com');
    expect(coerced.promptState).toBe('unset');
    expect(coerced.categories).toEqual({ mail: true, huddle: true });
  });
});
