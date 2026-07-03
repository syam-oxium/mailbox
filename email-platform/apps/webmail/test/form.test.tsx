import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SubmitButton, FormStatus } from '@app/components/form';
import { expectNoA11yViolations } from './axe';

describe('FormStatus (UI-NOTIF / UI-A11Y live regions)', () => {
  it('renders nothing without a message', () => {
    const { container } = render(<FormStatus result={{ ok: false }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('uses role=status + aria-live=polite for success', () => {
    render(<FormStatus result={{ ok: true, message: 'Saved' }} />);
    const el = screen.getByRole('status');
    expect(el).toHaveAttribute('aria-live', 'polite');
    expect(el).toHaveTextContent('Saved');
  });

  it('uses role=alert (assertive) for errors and text+icon, not colour alone', () => {
    render(<FormStatus result={{ ok: false, message: 'Bad input' }} />);
    const el = screen.getByRole('alert');
    expect(el).toHaveTextContent('⚠');
    expect(el).toHaveTextContent('Bad input');
  });

  it('SubmitButton renders an enabled submit control with no a11y violations', async () => {
    const { container } = render(
      <form>
        <SubmitButton>Send</SubmitButton>
      </form>,
    );
    const btn = screen.getByRole('button', { name: 'Send' });
    expect(btn).toHaveAttribute('type', 'submit');
    expect(btn).not.toBeDisabled();
    await expectNoA11yViolations(container);
  });
});
