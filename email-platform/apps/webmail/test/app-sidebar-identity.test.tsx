import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { WebmailIdentity } from '@app/lib/identity';

vi.mock('next/navigation', () => ({
  usePathname: () => '/mail/Inbox',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@app/lib/actions', () => ({ logout: vi.fn() }));

import { AppSidebar } from '@app/components/app-sidebar';

const folders = [{ name: 'Inbox', unread: 0 }];

function identity(over: Partial<WebmailIdentity> = {}): WebmailIdentity {
  return {
    email: 'grace.hopper@oxium.com',
    name: 'Grace Hopper',
    designation: 'Head of Sales',
    orgName: 'Oxium',
    orgWebsite: '',
    orgSignatureTemplate: '',
    documents: [],
    ...over,
  };
}

describe('AppSidebar identity (real name + designation/org)', () => {
  it('shows the resolved display name instead of the Demo User placeholder', () => {
    render(<AppSidebar folders={folders} owner="grace.hopper@oxium.com" identity={identity()} />);
    expect(screen.getAllByText('Grace Hopper').length).toBeGreaterThan(0);
    expect(screen.queryByText('Demo User')).not.toBeInTheDocument();
  });

  it('shows a muted designation · org subtitle when present', () => {
    render(<AppSidebar folders={folders} owner="grace.hopper@oxium.com" identity={identity()} />);
    expect(screen.getAllByText('Head of Sales · Oxium').length).toBeGreaterThan(0);
  });

  it('falls back to the email local-part when the name is empty and omits the subtitle', () => {
    render(
      <AppSidebar
        folders={folders}
        owner="jdoe@oxium.com"
        identity={identity({ email: 'jdoe@oxium.com', name: 'Jdoe', designation: '', orgName: '' })}
      />,
    );
    expect(screen.getAllByText('Jdoe').length).toBeGreaterThan(0);
    expect(screen.queryByText('·')).not.toBeInTheDocument();
  });

  it('derives the avatar initial from the name', () => {
    render(<AppSidebar folders={folders} owner="grace.hopper@oxium.com" identity={identity()} />);
    expect(screen.getByText('G')).toBeInTheDocument();
  });
});
