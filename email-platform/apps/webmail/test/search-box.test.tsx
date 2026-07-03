import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SearchBox } from '@app/components/search-box';
import { expectNoA11yViolations } from './axe';

const items = [
  { id: '1', text: 'Invoice from Ada Lovelace' },
  { id: '2', text: 'Weekly standup notes' },
  { id: '3', text: 'Invoice reminder' },
];

describe('SearchBox (UI-SEARCH-001/002/003)', () => {
  it('labels the input and announces the result count via a live region', async () => {
    render(<SearchBox items={items} label="Search mail" />);
    const input = screen.getByRole('searchbox', { name: 'Search mail' });
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('3 messages');

    fireEvent.change(input, { target: { value: 'invoice' } });
    expect(status).toHaveTextContent('2 results for “invoice”');
  });

  it('highlights matches with a non-colour cue (underline + bold mark)', async () => {
    const { container } = render(<SearchBox items={items} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'invoice' } });
    const mark = container.querySelector('mark');
    expect(mark).not.toBeNull();
    expect(mark?.className).toMatch(/underline/);
    expect(mark?.className).toMatch(/font-bold/);
  });

  it('has no axe accessibility violations', async () => {
    const { container } = render(<SearchBox items={items} />);
    await expectNoA11yViolations(container);
  });
});
