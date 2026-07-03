import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

// jsdom lacks ResizeObserver / matchMedia, which Radix primitives rely on.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
globalThis.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
})) as unknown as typeof globalThis.matchMedia;

// React form hooks (useFormState/useFormStatus) are provided by Next.js at runtime and are not
// resolvable under the SSR test transform. Provide deterministic stand-ins so client components
// that wrap them can be unit-tested. Rendering still goes through react-dom/client (unmocked).
vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return {
    ...actual,
    useFormStatus: () => ({ pending: false, data: null, method: null, action: null }),
    useFormState: <S>(_action: unknown, initialState: S): [S, () => void] => [
      initialState,
      () => {},
    ],
  };
});

afterEach(() => {
  cleanup();
});
