import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { KeyboardShortcuts, SHORTCUTS } from '@app/components/keyboard-shortcuts';
import { expectNoA11yViolations } from './axe';

describe('KeyboardShortcuts (UI-XUX-001 / UI-A11Y-031 / UI-PRIN-003)', () => {
  it('covers the high-frequency actions (reply, assign, resolve, next/prev, search)', () => {
    const actions = SHORTCUTS.map((s) => s.action.toLowerCase()).join(' ');
    expect(actions).toContain('reply');
    expect(actions).toContain('assign');
    expect(actions).toContain('resolve');
    expect(actions).toContain('next');
    expect(actions).toContain('search');
  });

  it('opens a labelled dialog from the trigger and lists shortcuts with kbd', async () => {
    render(<KeyboardShortcuts />);
    fireEvent.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Keyboard shortcuts');
    expect(dialog).toHaveTextContent(/remapped|modifier/i);
    expect(dialog.querySelector('kbd')).not.toBeNull();
    await expectNoA11yViolations(dialog as HTMLElement);
  });

  it('opens via the "?" key when not typing in a field', async () => {
    render(<KeyboardShortcuts />);
    fireEvent.keyDown(window, { key: '?' });
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
  });
});
