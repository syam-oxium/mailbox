import { describe, expect, it } from 'vitest';
import { decideNavigation, isSafeExternalUrl } from '../../src/shared/navigation-policy';

/**
 * The navigation allow-list is the shell's security boundary: whatever loads in-app inherits the
 * session cookie, the granted camera/microphone permissions and the preload bridge. These cases are
 * the ones that would matter if the rule regressed.
 */
const SERVER = 'https://threadbox.space';

describe('decideNavigation', () => {
  it('keeps the configured server in the app', () => {
    expect(decideNavigation(`${SERVER}/mail/Inbox`, SERVER)).toBe('allow-in-app');
    expect(decideNavigation(`${SERVER}/mail/thread/abc?x=1#y`, SERVER)).toBe('allow-in-app');
  });

  it('sends a different host to the browser rather than loading it in the shell', () => {
    expect(decideNavigation('https://example.com/', SERVER)).toBe('open-externally');
    expect(decideNavigation('http://threadbox.space/', SERVER)).toBe('open-externally');
    expect(decideNavigation('https://threadbox.space.evil.test/', SERVER)).toBe('open-externally');
  });

  it('treats a subdomain as a different origin', () => {
    expect(decideNavigation('https://admin.threadbox.space/', SERVER)).toBe('open-externally');
  });

  it('treats a different port as a different origin', () => {
    expect(decideNavigation('https://threadbox.space:8443/mail', SERVER)).toBe('open-externally');
  });

  it('hands mail and phone links to the OS', () => {
    expect(decideNavigation('mailto:someone@example.com', SERVER)).toBe('open-externally');
    expect(decideNavigation('tel:+15551234567', SERVER)).toBe('open-externally');
  });

  it('blocks schemes that could execute or exfiltrate locally', () => {
    for (const url of [
      'file:///etc/passwd',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'devtools://devtools/bundled/inspector.html',
      'chrome://settings',
      'blob:https://threadbox.space/abc',
      'not a url',
    ]) {
      expect(decideNavigation(url, SERVER), url).toBe('block');
    }
  });

  it('allows file URLs only when the caller opted in (the bundled error page)', () => {
    expect(decideNavigation('file:///app/dist/renderer/error.html', SERVER)).toBe('block');
    expect(
      decideNavigation('file:///app/dist/renderer/error.html', SERVER, { allowFileUrls: true }),
    ).toBe('allow-in-app');
  });

  it('blocks everything when the configured server is not a usable origin', () => {
    expect(decideNavigation('https://threadbox.space/', 'not-a-url')).toBe('open-externally');
  });
});

describe('isSafeExternalUrl', () => {
  it('permits only the schemes a browser or mail client would handle', () => {
    expect(isSafeExternalUrl('https://example.com')).toBe(true);
    expect(isSafeExternalUrl('mailto:a@b.test')).toBe(true);
    expect(isSafeExternalUrl('file:///Applications/Calculator.app')).toBe(false);
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalUrl('')).toBe(false);
  });
});
