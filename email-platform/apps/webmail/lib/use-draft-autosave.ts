'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface DraftSnapshot {
  to: string;
  subject: string;
  body: string;
}

const EMPTY: DraftSnapshot = { to: '', subject: '', body: '' };

/**
 * Draft autosave + restore (Doc-2 UI-COMP-005, UI-A11Y-056 Redundant Entry).
 * Persists the in-progress draft so navigation/crash never loses work and the user is not forced to
 * re-enter data they already provided. Storage is injectable for testing.
 */
export function useDraftAutosave(
  key: string,
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined = typeof localStorage !==
  'undefined'
    ? localStorage
    : undefined,
) {
  const [draft, setDraft] = useState<DraftSnapshot>(EMPTY);
  const [restored, setRestored] = useState(false);
  const storageRef = useRef(storage);

  useEffect(() => {
    const raw = storageRef.current?.getItem(key);
    if (raw) {
      try {
        setDraft({ ...EMPTY, ...(JSON.parse(raw) as Partial<DraftSnapshot>) });
        setRestored(true);
      } catch {
        /* ignore corrupt draft */
      }
    }
  }, [key]);

  const update = useCallback(
    (patch: Partial<DraftSnapshot>) => {
      setDraft((prev) => {
        const next = { ...prev, ...patch };
        storageRef.current?.setItem(key, JSON.stringify(next));
        return next;
      });
    },
    [key],
  );

  const clear = useCallback(() => {
    storageRef.current?.removeItem(key);
    setDraft(EMPTY);
    setRestored(false);
  }, [key]);

  return { draft, restored, update, clear };
}
