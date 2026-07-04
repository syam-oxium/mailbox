import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { RichTextEditor } from '@app/components/rich-text-editor';

/**
 * Device image upload in the shared editor: the "Upload image" toolbar button triggers a hidden file
 * input, POSTs the chosen file to /api/images, and inserts the returned relative URL at the caret.
 */

const png = () => new File([new Uint8Array([1, 2, 3])], 'pic.png', { type: 'image/png' });

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('RichTextEditor upload-image control', () => {
  it('exposes an accessible Upload image button next to the URL-insert button', () => {
    render(<RichTextEditor name="body" />);
    expect(screen.getByRole('button', { name: 'Upload image' })).toBeInTheDocument();
    // URL-insert button is kept alongside it.
    expect(screen.getByRole('button', { name: 'Insert image' })).toBeInTheDocument();
  });

  it('POSTs the picked file and inserts the returned /api/images URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ url: '/api/images/att_up1', id: 'att_up1' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(<RichTextEditor name="body" />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [png()] } });

    await waitFor(() => {
      const img = container.querySelector('[contenteditable] img');
      expect(img?.getAttribute('src')).toBe('/api/images/att_up1');
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/images');
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);

    const hidden = container.querySelector('input[type="hidden"][name="body"]') as HTMLInputElement;
    expect(hidden.value).toContain('/api/images/att_up1');
  });

  it('surfaces a server rejection message and inserts nothing', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Image too large' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(<RichTextEditor name="body" />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [png()] } });

    await waitFor(() => {
      expect(screen.getByText('Image too large')).toBeInTheDocument();
    });
    expect(container.querySelector('[contenteditable] img')).toBeNull();
  });
});
