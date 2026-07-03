'use client';

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

/**
 * Toast + Undo system (Doc-2 UI-QUEUE-006, UI-XUX-003/004, UI-A11Y-061, UI-NOTIF-001/002).
 * - Optimistic actions surface a confirmation with an Undo affordance.
 * - Announcements use scoped politeness: assertive for errors, polite for routine confirmations.
 * - Timing is adjustable via `durationMs` (UI-A11Y-032); pass 0 to require manual dismiss.
 */
export interface Toast {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
  onUndo?: () => void;
  durationMs?: number;
}

interface ToastContextValue {
  toasts: Toast[];
  notify: (t: Omit<Toast, 'id'>) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const notify = useCallback(
    (t: Omit<Toast, 'id'>) => {
      const id = Math.random().toString(36).slice(2);
      const toast: Toast = { id, durationMs: 6000, ...t };
      setToasts((prev) => [...prev, toast]);
      if (toast.durationMs && toast.durationMs > 0) {
        const timer = setTimeout(() => dismiss(id), toast.durationMs);
        timers.current.set(id, timer);
      }
      return id;
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ toasts, notify, dismiss }}>
      {children}
      <ToastViewport toasts={toasts} dismiss={dismiss} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}

function ToastViewport({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: string) => void }) {
  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {toasts
          .filter((t) => t.tone !== 'error')
          .map((t) => t.message)
          .join('. ')}
      </div>
      <div role="alert" aria-live="assertive" className="sr-only">
        {toasts
          .filter((t) => t.tone === 'error')
          .map((t) => t.message)
          .join('. ')}
      </div>
      <ol
        aria-label="Notifications"
        className="fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2"
      >
        {toasts.map((t) => (
          <li
            key={t.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm shadow-float"
          >
            <span>{t.message}</span>
            <span className="flex items-center gap-2">
              {t.onUndo ? (
                <button
                  type="button"
                  className="font-medium underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    t.onUndo?.();
                    dismiss(t.id);
                  }}
                >
                  Undo
                </button>
              ) : null}
              <button
                type="button"
                aria-label="Dismiss notification"
                className="text-muted-foreground hover:text-foreground"
                onClick={() => dismiss(t.id)}
              >
                ×
              </button>
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
