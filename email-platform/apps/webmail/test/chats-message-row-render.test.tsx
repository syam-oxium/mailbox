import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TooltipProvider } from '@email-platform/ui';
import { MessageRow } from '@app/app/mail/chats/thread/message-row';
import type { MessageVM } from '@app/app/mail/chats/thread/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const noop = () => {};

function baseMessage(overrides: Partial<MessageVM>): MessageVM {
  return {
    id: 'm1',
    conversationId: 'c1',
    senderEmail: 'ada@acme.com',
    senderName: 'Ada Lovelace',
    body: '',
    createdAt: '2026-07-01T10:00:00.000Z',
    mine: false,
    reactions: [],
    ...overrides,
  };
}

function renderRow(message: MessageVM) {
  return render(
    <TooltipProvider>
      <MessageRow
        message={message}
        showHeader
        onReact={noop}
        onEdit={noop}
        onDelete={noop}
        onOpenThread={noop}
      />
    </TooltipProvider>,
  );
}

describe('chats / MessageRow render paths', () => {
  it('renders a formatted (html) message as sanitized markup', () => {
    const { container } = renderRow(
      baseMessage({ body: '<strong>bold</strong> and <em>italic</em>', format: 'html' }),
    );
    expect(container.querySelector('strong')?.textContent).toBe('bold');
    expect(container.querySelector('em')?.textContent).toBe('italic');
  });

  it('renders a formatted link with safe rel attributes', () => {
    const { container } = renderRow(
      baseMessage({ body: '<a href="https://example.com">docs</a>', format: 'html' }),
    );
    const link = container.querySelector('a');
    expect(link).not.toBeNull();
    expect(link?.getAttribute('href')).toBe('https://example.com');
    // sanitizeEmailHtml forces safe link behaviour.
    expect(link?.getAttribute('rel')).toContain('noopener');
  });

  it('re-sanitizes on render: a dangerous tag in an html body never executes', () => {
    const { container } = renderRow(
      baseMessage({ body: '<img src=x onerror="alert(1)"><strong>ok</strong>', format: 'html' }),
    );
    // The onerror handler is stripped by the sanitizer (defence-in-depth on render).
    expect(container.querySelector('img')?.getAttribute('onerror')).toBeNull();
    expect(container.querySelector('strong')?.textContent).toBe('ok');
  });

  it('renders a legacy plain message unchanged (no format key)', () => {
    renderRow(baseMessage({ body: 'just plain text' }));
    expect(screen.getByText('just plain text')).toBeInTheDocument();
  });

  it('escapes HTML in a plain-text body instead of executing it', () => {
    const { container } = renderRow(baseMessage({ body: '<img src=x onerror="alert(1)"> hello' }));
    // The plain path renders React text nodes — no <img> element is created from the body string.
    expect(container.querySelector('img')).toBeNull();
    // The literal text (including the angle brackets) is shown verbatim.
    expect(screen.getByText(/<img src=x onerror="alert\(1\)"> hello/)).toBeInTheDocument();
  });

  it('linkifies URLs and pills @mentions in a plain-text body (legacy soft-render)', () => {
    const { container } = renderRow(
      baseMessage({ body: 'see https://acme.com and hi @ada@acme.com' }),
    );
    const link = container.querySelector('a[href="https://acme.com"]');
    expect(link).not.toBeNull();
    expect(link?.getAttribute('rel')).toContain('noopener');
    expect(screen.getByText('@ada@acme.com')).toBeInTheDocument();
  });
});
