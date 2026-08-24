import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render } from '@testing-library/react';

/**
 * The web app's half of the desktop integration: the OS unread badge and `mailto:` deep links.
 *
 * The important cases are the ones that only bite in the shipped app — a badge that never updates,
 * a composer that reopens on every refresh, and the browser build accidentally depending on a
 * bridge that is not there.
 */

const route = { pathname: '/mail/Inbox', search: '' };
const replace = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(route.search),
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
}));

import { DesktopBridge } from '@app/components/desktop-bridge';

const FOLDERS = [
  { name: 'Inbox', unread: 4 },
  { name: 'Archive', unread: 9 },
];

function installBridge() {
  const setUnreadCount = vi.fn();
  (window as unknown as { threadbox?: unknown }).threadbox = { isDesktop: true, setUnreadCount };
  return setUnreadCount;
}

beforeEach(() => {
  route.pathname = '/mail/Inbox';
  route.search = '';
  replace.mockClear();
});

afterEach(() => {
  delete (window as unknown as { threadbox?: unknown }).threadbox;
});

describe('unread badge', () => {
  it('reports the Inbox count, not the sum of every folder', () => {
    const setUnreadCount = installBridge();
    render(<DesktopBridge folders={FOLDERS} onCompose={vi.fn()} />);
    expect(setUnreadCount).toHaveBeenCalledWith(4);
  });

  it('clears the badge when the inbox is empty', () => {
    const setUnreadCount = installBridge();
    render(<DesktopBridge folders={[{ name: 'Inbox', unread: 0 }]} onCompose={vi.fn()} />);
    expect(setUnreadCount).toHaveBeenCalledWith(0);
  });

  it('does nothing at all in a browser tab', () => {
    // The same build serves both; a missing bridge must never throw.
    expect(() => render(<DesktopBridge folders={FOLDERS} onCompose={vi.fn()} />)).not.toThrow();
  });
});

describe('compose deep link', () => {
  it('opens a prefilled composer from the query the shell built out of a mailto', () => {
    route.search = 'compose=1&to=a%40example.com&cc=c%40example.com&subject=Hi+there';
    const onCompose = vi.fn();
    render(<DesktopBridge folders={FOLDERS} onCompose={onCompose} />);
    expect(onCompose).toHaveBeenCalledWith({
      to: 'a@example.com',
      cc: 'c@example.com',
      subject: 'Hi there',
    });
  });

  it('turns a plain-text body into HTML the composer can render', () => {
    route.search = `compose=1&body=${encodeURIComponent('line one\nline two')}`;
    const onCompose = vi.fn();
    render(<DesktopBridge folders={FOLDERS} onCompose={onCompose} />);
    expect(onCompose.mock.calls[0]?.[0]?.body).toBe('line one<br />line two');
  });

  it('neutralises markup in a mailto body rather than injecting it', () => {
    route.search = `compose=1&body=${encodeURIComponent('<img src=x onerror=alert(1)>')}`;
    const onCompose = vi.fn();
    render(<DesktopBridge folders={FOLDERS} onCompose={onCompose} />);
    expect(onCompose.mock.calls[0]?.[0]?.body).toBe('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('strips the compose parameters so a refresh does not reopen the composer', () => {
    route.search = 'compose=1&to=a%40example.com&folder=Inbox';
    render(<DesktopBridge folders={FOLDERS} onCompose={vi.fn()} />);
    expect(replace).toHaveBeenCalledWith('/mail/Inbox?folder=Inbox', { scroll: false });
  });

  it('drops the query entirely when nothing else was in it', () => {
    route.search = 'compose=1';
    render(<DesktopBridge folders={FOLDERS} onCompose={vi.fn()} />);
    expect(replace).toHaveBeenCalledWith('/mail/Inbox', { scroll: false });
  });

  it('leaves an ordinary navigation alone', () => {
    route.search = 'q=invoice';
    const onCompose = vi.fn();
    render(<DesktopBridge folders={FOLDERS} onCompose={onCompose} />);
    expect(onCompose).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
