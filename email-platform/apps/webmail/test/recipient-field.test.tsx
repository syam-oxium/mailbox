import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

vi.mock('@app/lib/mail-actions', () => ({
  suggestRecipients: vi.fn(async () => [
    { name: 'Alex Carter', email: 'alex.carter@example.com', source: 'gal' },
    { name: 'Alex Smith', email: 'alex@monday.com', source: 'personal' },
  ]),
}));

import { RecipientField } from '@app/components/recipient-field';

function hidden(container: HTMLElement, name: string): HTMLInputElement {
  return container.querySelector(`input[type="hidden"][name="${name}"]`) as HTMLInputElement;
}

beforeEach(() => vi.clearAllMocks());

describe('RecipientField (recipient chips + autocomplete)', () => {
  it('starts from an initial comma-separated value', () => {
    const { container } = render(
      <RecipientField name="to" label="To recipients" inputId="to" initial="a@x.com, b@y.com" />,
    );
    expect(hidden(container, 'to')).toHaveValue('a@x.com,b@y.com');
    expect(screen.getByLabelText('Remove a@x.com')).toBeInTheDocument();
  });

  it('shows a "Select a person" autocomplete and adds the chosen recipient', async () => {
    const { container } = render(<RecipientField name="to" label="To recipients" inputId="to" />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'alex' } });
    expect(await screen.findByText('Select a person')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('option', { name: /Alex Carter/i }));
    expect(hidden(container, 'to')).toHaveValue('alex.carter@example.com');
  });

  it('commits a typed email on Enter and dedupes', () => {
    const { container } = render(<RecipientField name="to" label="To recipients" inputId="to" />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'sam@acme.com' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(hidden(container, 'to')).toHaveValue('sam@acme.com');
    // Duplicate is ignored.
    fireEvent.change(input, { target: { value: 'sam@acme.com' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(hidden(container, 'to')).toHaveValue('sam@acme.com');
  });

  it('submits a valid typed address even without Enter (guards the dropped-Cc race)', () => {
    // Regression: clicking Send right after typing an address used to drop it, because the hidden
    // value only reflected committed chips and the blur-commit re-render raced the form submit.
    const { container } = render(<RecipientField name="cc" label="Cc recipients" inputId="cc" />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'goutham@example.com' } });
    // No Enter, no blur — the hidden value must already include the typed address.
    expect(hidden(container, 'cc')).toHaveValue('goutham@example.com');
  });

  it('does not submit an incomplete typed token', () => {
    const { container } = render(<RecipientField name="cc" label="Cc recipients" inputId="cc" />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'goutham@' } });
    expect(hidden(container, 'cc')).toHaveValue('');
  });

  it('does not commit a non-email token', () => {
    const { container } = render(<RecipientField name="to" label="To recipients" inputId="to" />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'not-an-email' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(hidden(container, 'to')).toHaveValue('');
  });

  it('removes the last chip on Backspace when the input is empty', () => {
    const { container } = render(
      <RecipientField name="to" label="To recipients" inputId="to" initial="a@x.com,b@y.com" />,
    );
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Backspace' });
    expect(hidden(container, 'to')).toHaveValue('a@x.com');
  });

  it('has no accessibility violations with suggestions open', async () => {
    const { container } = render(<RecipientField name="to" label="To recipients" inputId="to" />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'alex' } });
    await waitFor(() => screen.getByText('Select a person'));
    await expectNoA11yViolations(container);
  });
});
