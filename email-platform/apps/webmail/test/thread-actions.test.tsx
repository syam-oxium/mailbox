import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

const star = vi.fn(async (..._a: unknown[]) => {});
const archive = vi.fn(async (..._a: unknown[]) => {});
const trash = vi.fn(async (..._a: unknown[]) => {});
const markRead = vi.fn(async (..._a: unknown[]) => {});
const refresh = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@app/lib/mail-actions', () => ({
  starMessage: (...a: unknown[]) => star(...a),
  archiveMessage: (...a: unknown[]) => archive(...a),
  trashMessage: (...a: unknown[]) => trash(...a),
  markThreadRead: (...a: unknown[]) => markRead(...a),
}));

import { ThreadActions } from '@app/components/thread-actions';

describe('ThreadActions (UI-THREAD)', () => {
  beforeEach(() => {
    star.mockClear();
    archive.mockClear();
    trash.mockClear();
    refresh.mockClear();
  });

  it('reflects starred state via aria-pressed', () => {
    render(<ThreadActions messageIds={['m1']} starred={true} />);
    expect(screen.getByRole('button', { name: /Starred/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('toggles star and refreshes the view', async () => {
    render(<ThreadActions messageIds={['m1']} starred={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Star/ }));
    await waitFor(() => expect(star).toHaveBeenCalledWith('m1', true));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('archives every message in the thread', async () => {
    render(<ThreadActions messageIds={['m1', 'm2']} starred={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Archive/ }));
    await waitFor(() => expect(archive).toHaveBeenCalledTimes(2));
  });

  it('has no axe violations', async () => {
    const { container } = render(<ThreadActions messageIds={['m1']} starred={false} />);
    await expectNoA11yViolations(container);
  });
});
