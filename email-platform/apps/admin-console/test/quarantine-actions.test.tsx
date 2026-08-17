import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

const release = vi.fn(async (..._a: unknown[]) => ({ ok: true, delivered: 1, dropped: [] }));
const deny = vi.fn(async (..._a: unknown[]) => ({ ok: true, delivered: 0, dropped: [] }));
const refresh = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@app/lib/security-actions', () => ({
  releaseQuarantine: (...a: unknown[]) => release(...a),
  denyQuarantine: (...a: unknown[]) => deny(...a),
}));

import { QuarantineActions } from '@app/components/quarantine-actions';

describe('QuarantineActions (UI-QUAR / UI-NOTIF)', () => {
  beforeEach(() => {
    release.mockClear();
    deny.mockClear();
    refresh.mockClear();
  });

  it('shows Reviewed (no actions) for already-reviewed entries', () => {
    render(<QuarantineActions id="q1" state="released" />);
    expect(screen.getByText('Reviewed')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers Release and Deny for pending entries with a polite live region', () => {
    render(<QuarantineActions id="q1" state="pending_review" />);
    expect(screen.getByRole('button', { name: 'Release' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deny' })).toBeInTheDocument();
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
  });

  it('releases a message and announces the actual delivery outcome', async () => {
    render(<QuarantineActions id="q1" state="pending_review" />);
    fireEvent.click(screen.getByRole('button', { name: 'Release' }));
    await waitFor(() => expect(release).toHaveBeenCalledWith('q1'));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Released — delivered to 1 recipient(s).',
      ),
    );
  });

  it('announces a refusal as a visible error instead of claiming success', async () => {
    release.mockResolvedValueOnce({
      ok: false,
      error: 'x is not a named quarantine reviewer',
    } as never);
    render(<QuarantineActions id="q1" state="pending_review" />);
    fireEvent.click(screen.getByRole('button', { name: 'Release' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Review failed: x is not a named quarantine reviewer',
      ),
    );
  });

  it('has no axe violations', async () => {
    const { container } = render(<QuarantineActions id="q1" state="pending_review" />);
    await expectNoA11yViolations(container);
  });
});
