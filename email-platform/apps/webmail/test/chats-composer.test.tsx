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
