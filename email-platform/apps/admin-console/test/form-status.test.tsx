import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FormStatus } from '@app/components/form';

describe('FormStatus — generated-password handoff (UI-ADM credential copy)', () => {
  it('renders a generated password in a delimited code chip, never inline in the prose', () => {
    render(
      <FormStatus
        result={{
          ok: true,
          message: 'New temporary password for a@x.com.',
          password: 'MbopuGWB4za9cX9!',
        }}
      />,
    );
    // The password renders in a <code> element with its FULL value including the trailing '!'.
    const code = document.querySelector('code');
    expect(code?.textContent).toBe('MbopuGWB4za9cX9!');
    // The prose does NOT contain the password (so it can't be mis-copied from a sentence — the bug).
    const prose = screen.getByText(/New temporary password/);
    expect(prose.textContent).not.toContain('MbopuGWB4za9cX9!');
    // A copy affordance is present.
    expect(screen.getByRole('button', { name: /copy/i })).toBeTruthy();
  });

  it('renders nothing when there is neither message nor password', () => {
    const { container } = render(<FormStatus result={{ ok: false }} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders an error with alert role and no password chip', () => {
    render(<FormStatus result={{ ok: false, message: 'Could not reset password' }} />);
    expect(screen.getByRole('alert').textContent).toContain('Could not reset password');
    expect(document.querySelector('code')).toBeNull();
  });
});
