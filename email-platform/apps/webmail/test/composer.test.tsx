import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, renderHook, act } from '@testing-library/react';
import { MentionCombobox } from '@app/components/mention-combobox';
import { ConfirmDialog } from '@app/components/confirm-dialog';
import { ComposeModeSwitch, FromField, TemplateInserter } from '@app/components/composer-support';
import { scanForSensitive, DlpNotice, ConfidentialBanner } from '@app/components/dlp';
import { useDraftAutosave } from '@app/lib/use-draft-autosave';
import { Button } from '@email-platform/ui';
import { expectNoA11yViolations } from './axe';

const people = [
  { id: '1', name: 'Ada Lovelace' },
  { id: '2', name: 'Alan Turing' },
];

describe('MentionCombobox (UI-COLLAB-004 / UI-A11Y-093)', () => {
  it('implements the ARIA combobox pattern and mentions on Enter', () => {
    const onMention = vi.fn();
    render(<MentionCombobox people={people} onMention={onMention} />);
    const input = screen.getByRole('combobox', { name: 'Mention a teammate' });
    expect(input).toHaveAttribute('aria-autocomplete', 'list');
    fireEvent.change(input, { target: { value: 'ala' } });
    expect(input).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onMention).toHaveBeenCalledWith(people[1]);
  });
});

describe('ConfirmDialog (UI-A11Y-055 / UI-COMP-004 / UI-RISK-14)', () => {
  it('requires explicit confirmation before running an irreversible action', async () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        trigger={<Button>Send to all</Button>}
        title="Send to 500 recipients?"
        description="This mass send cannot be undone."
        confirmLabel="Send"
        onConfirm={onConfirm}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send to all' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('cannot be undone');
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onConfirm).toHaveBeenCalled();
  });
});

describe('ComposeModeSwitch (UI-COLLAB-003 / UI-RISK-04)', () => {
  it('distinguishes reply vs internal note programmatically', () => {
    const onChange = vi.fn();
    const { rerender } = render(<ComposeModeSwitch mode="reply" onChange={onChange} />);
    expect(screen.getByRole('radio', { name: 'Reply to customer' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Internal note' }));
    expect(onChange).toHaveBeenCalledWith('note');
    rerender(<ComposeModeSwitch mode="note" onChange={onChange} />);
    expect(screen.getByRole('status')).toHaveTextContent('customer will NOT see this');
  });
});

describe('FromField (UI-COMP-001 / UI-RISK-05)', () => {
  it('shows and sends the verified team address', () => {
    const { container } = render(<FromField teamAddress="support@acme.com" />);
    expect(screen.getByText('support@acme.com')).toBeInTheDocument();
    expect(container.querySelector('input[name="from"]')).toHaveValue('support@acme.com');
  });
});

describe('DLP scanner (UI-COMP-003 / UI-PRIN-009)', () => {
  it('detects card numbers, national IDs, and secrets', () => {
    expect(scanForSensitive('card 4111 1111 1111 1111')[0].kind).toBe('credit-card');
    expect(scanForSensitive('ssn 123-45-6789').some((f) => f.kind === 'ssn')).toBe(true);
    expect(scanForSensitive('password: hunter2').some((f) => f.kind === 'secret')).toBe(true);
    expect(scanForSensitive('just a normal message')).toHaveLength(0);
  });
  it('renders an actionable, announced notice + honest confidential banner', async () => {
    const { container } = render(
      <div>
        <DlpNotice findings={scanForSensitive('password: x')} />
        <ConfidentialBanner />
      </div>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Sensitive content');
    expect(screen.getByText(/not encryption/i)).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});

describe('TemplateInserter (UI-PRIN-007)', () => {
  it('inserts a chosen template body', () => {
    const onInsert = vi.fn();
    render(
      <TemplateInserter
        templates={[{ id: 't1', name: 'Greeting', body: 'Hello!' }]}
        onInsert={onInsert}
      />,
    );
    fireEvent.change(screen.getByRole('combobox', { name: 'Insert template' }), {
      target: { value: 't1' },
    });
    expect(onInsert).toHaveBeenCalledWith('Hello!');
  });
});

describe('useDraftAutosave (UI-COMP-005 / UI-A11Y-056)', () => {
  it('persists and restores a draft, avoiding redundant entry', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    const { result } = renderHook(() => useDraftAutosave('draft-1', storage));
    act(() => result.current.update({ subject: 'Hi', body: 'Body' }));
    expect(JSON.parse(store.get('draft-1')!).subject).toBe('Hi');

    const second = renderHook(() => useDraftAutosave('draft-1', storage));
    expect(second.result.current.restored).toBe(true);
    expect(second.result.current.draft.subject).toBe('Hi');
  });
});
