import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

const assignToMe = vi.fn(async (..._a: unknown[]) => {});
const setState = vi.fn(async (..._a: unknown[]) => {});
const simulateCollision = vi.fn(async (..._a: unknown[]) => true);
const refresh = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@app/lib/shared-actions', () => ({
  assignToMe: (...a: unknown[]) => assignToMe(...a),
  setState: (...a: unknown[]) => setState(...a),
  simulateCollision: (...a: unknown[]) => simulateCollision(...a),
}));

import { SharedConversationRow } from '@app/app/mail/shared/shared-conversation-row';

const convo = { id: 'c1', subject: 'Refund request', state: 'open', assignee: null };

describe('SharedConversationRow (UI-COLLAB)', () => {
  beforeEach(() => {
    assignToMe.mockClear();
    setState.mockClear();
    refresh.mockClear();
  });

  it('shows subject, state and unassigned status', () => {
    render(
      <ul>
        <SharedConversationRow convo={convo} />
      </ul>,
    );
    expect(screen.getByText('Refund request')).toBeInTheDocument();
    expect(screen.getByText('Unassigned')).toBeInTheDocument();
  });

  it('assigns the conversation to the current agent', async () => {
    render(
      <ul>
        <SharedConversationRow convo={convo} />
      </ul>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Assign to me' }));
    await waitFor(() => expect(assignToMe).toHaveBeenCalledWith('c1'));
  });

  it('surfaces a collision warning as an alert (UI-COLLAB-003)', async () => {
    render(
      <ul>
        <SharedConversationRow convo={convo} />
      </ul>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Another agent is replying/);
  });

  it('has no axe violations', async () => {
    const { container } = render(
      <ul>
        <SharedConversationRow convo={convo} />
      </ul>,
    );
    await expectNoA11yViolations(container);
  });
});
