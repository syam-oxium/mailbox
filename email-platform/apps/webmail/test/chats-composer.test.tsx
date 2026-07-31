import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TooltipProvider } from '@email-platform/ui';
import { Composer } from '@app/app/mail/chats/thread/composer';

// --- Helpers -----------------------------------------------------------------

function renderComposer(props?: Partial<Parameters<typeof Composer>[0]>) {
  const onSend = vi.fn();
  const onInput = vi.fn();
  render(
    <TooltipProvider>
      <Composer
        placeholder="Message #general"
        conversationId="c1"
        onSend={onSend}
        onInput={onInput}
        {...props}
      />
    </TooltipProvider>,
  );
  const textarea = screen.getByLabelText('Message #general') as HTMLTextAreaElement;
  return { onSend, onInput, textarea };
}

/** Type a value and set the selection range, mirroring a user selecting text before formatting. */
function typeAndSelect(textarea: HTMLTextAreaElement, value: string, start: number, end: number) {
  fireEvent.change(textarea, { target: { value } });
  textarea.setSelectionRange(start, end);
}

describe('chats / Composer (themed prompt-box)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders a labelled textarea and a send button', () => {
    renderComposer();
    expect(screen.getByLabelText('Message #general')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
  });

  it('Enter submits a plain message (no format) and clears the body', () => {
    const { onSend, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: 'hello team' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('hello team', undefined);
    expect(textarea.value).toBe('');
  });

  it('does NOT auto-format a typed message that merely looks like markdown', () => {
    const { onSend, textarea } = renderComposer();
    // The user never touched a formatting control, so "2 * 3 * 4" / "snake_case_var" must stay
    // literal plain text — we key off explicit intent, never sniff the text (avoids the classic
    // markdown false-positives on maths and identifiers).
    fireEvent.change(textarea, { target: { value: '2 * 3 * 4 and snake_case_var' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('2 * 3 * 4 and snake_case_var', undefined);
  });

  it('DOES format typed markdown that hugs a word (Slack parity, no toolbar needed)', () => {
    const { onSend, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: 'ship *bold* now' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('ship *bold* now', { format: 'markdown' });
  });

  it('Shift+Enter does NOT submit', () => {
    const { onSend, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: 'line one' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('empty / whitespace-only never sends', () => {
    const { onSend, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: '   ' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('onInput fires on non-empty keystroke (drives the typing indicator)', () => {
    const { onInput, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: 'typing…' } });
    expect(onInput).toHaveBeenCalled();
  });

  it('Bold wraps the current selection with * markers', () => {
    const { textarea } = renderComposer();
    typeAndSelect(textarea, 'make bold now', 5, 9); // select "bold"
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }));
    expect(textarea.value).toBe('make *bold* now');
  });

  it('Italic wraps the current selection with _ markers', () => {
    const { textarea } = renderComposer();
    typeAndSelect(textarea, 'go italic go', 3, 9); // select "italic"
    fireEvent.click(screen.getByRole('button', { name: 'Italic' }));
    expect(textarea.value).toBe('go _italic_ go');
  });

  it('a formatted send emits { format: "markdown" }', () => {
    const { onSend, textarea } = renderComposer();
    typeAndSelect(textarea, 'bold', 0, 4);
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }));
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('*bold*', { format: 'markdown' });
  });

  it('Cmd/Ctrl+B toggles bold on the selection', () => {
    const { textarea } = renderComposer();
    typeAndSelect(textarea, 'word', 0, 4);
    fireEvent.keyDown(textarea, { key: 'b', ctrlKey: true });
    expect(textarea.value).toBe('*word*');
  });

  it('hide-formatting toggle shows/hides the toolbar', async () => {
    renderComposer();
    // Toolbar is visible by default; the toggle reports its pressed state.
    expect(screen.getByRole('toolbar', { name: 'Text formatting' })).toBeInTheDocument();
    const hideBtn = screen.getByRole('button', { name: 'Hide formatting' });
    expect(hideBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(hideBtn);
    // The toolbar unmounts (framer-motion exit animation is async in jsdom).
    await waitFor(() =>
      expect(screen.queryByRole('toolbar', { name: 'Text formatting' })).not.toBeInTheDocument(),
    );
    // Toggling back shows it again.
    fireEvent.click(screen.getByRole('button', { name: 'Show formatting' }));
    expect(screen.getByRole('toolbar', { name: 'Text formatting' })).toBeInTheDocument();
  });

  it('disabled prevents sending', () => {
    const { onSend, textarea } = renderComposer({ disabled: true });
    fireEvent.change(textarea, { target: { value: 'nope' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe('chats / Composer "/" command menu (Notion-style)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('typing "/" opens the command menu; typing filters it', () => {
    const { textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: '/' } });
    expect(screen.getByRole('listbox', { name: 'Message commands' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Heading 1/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Calendar date/ })).toBeInTheDocument();
    fireEvent.change(textarea, { target: { value: '/h1' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: /Heading 1/ })).toBeInTheDocument();
  });

  it('Enter while the menu is open applies the command instead of sending', () => {
    const { onSend, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: '/h1' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea.value).toBe('# ');
    // The applied heading sends as markdown once the user submits for real.
    fireEvent.change(textarea, { target: { value: '# Launch plan' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('# Launch plan', { format: 'markdown' });
  });

  it('arrow keys move the highlight; the highlighted command is the one applied', () => {
    const { textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: '/head' } });
    // h1, h2, h3 match — ArrowDown moves the highlight to Heading 2.
    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(textarea.value).toBe('## ');
  });

  it('clicking a command applies it (mousedown keeps the textarea focused)', () => {
    const { textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: '/quo' } });
    fireEvent.mouseDown(screen.getByRole('option', { name: /Quote/ }));
    expect(textarea.value).toBe('> ');
  });

  it('Escape dismisses the menu and Enter then sends the literal text', () => {
    const { onSend, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: '/h1' } });
    fireEvent.keyDown(textarea, { key: 'Escape' });
    expect(screen.queryByRole('listbox', { name: 'Message commands' })).not.toBeInTheDocument();
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('/h1', undefined);
  });

  it('mid-word slashes never open the menu', () => {
    const { textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: 'a/b' } });
    expect(screen.queryByRole('listbox', { name: 'Message commands' })).not.toBeInTheDocument();
  });

  it('enableCalendarMention={false} hides the calendar command', () => {
    const { textarea } = renderComposer({ enableCalendarMention: false });
    fireEvent.change(textarea, { target: { value: '/cal' } });
    expect(screen.queryByRole('option', { name: /Calendar date/ })).not.toBeInTheDocument();
  });
});

describe('chats / Composer "@" people mentions (WhatsApp-style)', () => {
  const PEOPLE = [
    { email: 'ada@partner.com', name: 'Ada Byron' },
    { email: 'sam@acme.com', name: 'Sam Rivera' },
  ];

  beforeEach(() => vi.clearAllMocks());

  it('typing "@" lists the offered people; typing filters them', () => {
    const { textarea } = renderComposer({ mentionPeople: PEOPLE });
    fireEvent.change(textarea, { target: { value: '@' } });
    expect(screen.getByRole('listbox', { name: 'Mention someone' })).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
    fireEvent.change(textarea, { target: { value: '@sa' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: /Sam Rivera/ })).toBeInTheDocument();
  });

  it('Enter picks the highlighted person, inserting @email — it does not send', () => {
    const { onSend, textarea } = renderComposer({ mentionPeople: PEOPLE });
    fireEvent.change(textarea, { target: { value: 'ping @sa' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea.value).toBe('ping @sam@acme.com ');
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('ping @sam@acme.com', undefined);
  });

  it('clicking a person inserts their mention', () => {
    const { textarea } = renderComposer({ mentionPeople: PEOPLE });
    fireEvent.change(textarea, { target: { value: '@' } });
    fireEvent.mouseDown(screen.getByRole('option', { name: /Ada Byron/ }));
    expect(textarea.value).toBe('@ada@partner.com ');
  });

  it('Escape dismisses the menu without touching the draft', () => {
    const { textarea } = renderComposer({ mentionPeople: PEOPLE });
    fireEvent.change(textarea, { target: { value: '@ad' } });
    fireEvent.keyDown(textarea, { key: 'Escape' });
    expect(screen.queryByRole('listbox', { name: 'Mention someone' })).not.toBeInTheDocument();
    expect(textarea.value).toBe('@ad');
  });

  it('no offered people never opens the menu', () => {
    const { textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: '@' } });
    expect(screen.queryByRole('listbox', { name: 'Mention someone' })).not.toBeInTheDocument();
  });

  it('a mid-word @ never opens the menu', () => {
    const { textarea } = renderComposer({ mentionPeople: PEOPLE });
    fireEvent.change(textarea, { target: { value: 'a@b' } });
    expect(screen.queryByRole('listbox', { name: 'Mention someone' })).not.toBeInTheDocument();
  });
});

describe('chats / Composer calendar date mention', () => {
  beforeEach(() => vi.clearAllMocks());

  /** Local-midnight instant for a day offset from today, as the composer computes it. */
  function localMidnightIso(dayOffset: number): string {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset).toISOString();
  }

  it('picking a date inserts the 📅 label, shows the chip, and rides on the send', () => {
    const { onSend, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: '/cal' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    // The picker replaced the menu; the token is gone from the draft.
    const dialog = screen.getByRole('dialog', { name: 'Pick a date to mention' });
    expect(dialog).toBeInTheDocument();
    expect(textarea.value).toBe('');

    // Confirm today (the default selection) with no time -> all-day mention.
    fireEvent.click(screen.getByRole('button', { name: 'Add date' }));
    expect(
      screen.queryByRole('dialog', { name: 'Pick a date to mention' }),
    ).not.toBeInTheDocument();
    expect(textarea.value).toMatch(/^📅 /);
    expect(screen.getByText('Adds to calendar · email reminder')).toBeInTheDocument();

    const label = textarea.value.slice('📅 '.length);
    fireEvent.change(textarea, { target: { value: `${textarea.value} — review contract` } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith(`📅 ${label} — review contract`, {
      calendarMention: {
        startIso: localMidnightIso(0),
        endIso: localMidnightIso(1),
        allDay: true,
        label,
      },
    });
    // The chip clears with the draft.
    expect(screen.queryByText('Adds to calendar · email reminder')).not.toBeInTheDocument();
  });

  it('a typed time makes the mention a 30-minute timed event', () => {
    const { onSend, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: '/cal' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    fireEvent.change(screen.getByLabelText('Time (optional)'), { target: { value: '2pm' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add date' }));
    fireEvent.keyDown(textarea, { key: 'Enter' });

    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 14, 0, 0, 0);
    const opts = onSend.mock.calls[0]?.[1] as {
      calendarMention?: { startIso: string; endIso: string; allDay: boolean };
    };
    expect(opts.calendarMention?.allDay).toBe(false);
    expect(opts.calendarMention?.startIso).toBe(start.toISOString());
    expect(opts.calendarMention?.endIso).toBe(
      new Date(start.getTime() + 30 * 60 * 1000).toISOString(),
    );
  });

  it('removing the chip cancels the calendar mention but keeps the text', () => {
    const { onSend, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: '/cal' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Add date' }));
    const inserted = textarea.value;
    expect(inserted).toMatch(/^📅 /);
    fireEvent.click(screen.getByRole('button', { name: 'Remove calendar date' }));
    expect(screen.queryByText('Adds to calendar · email reminder')).not.toBeInTheDocument();
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith(inserted, undefined);
  });
});
