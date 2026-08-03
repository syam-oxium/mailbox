'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type {
  CycleVM,
  ItemVM,
  LabelVM,
  MemberVM,
  ModuleVM,
  ProjectVM,
  StateVM,
} from '../work-lib';

export interface WorkContextValue {
  project: ProjectVM;
  states: StateVM[];
  labels: LabelVM[];
  cycles: CycleVM[];
  modules: ModuleVM[];
  members: MemberVM[];
  items: ItemVM[];
  /** Open the peek panel for one item (no route change). */
  openItem: (itemId: string) => void;
  peekItemId: string | null;
  closePeek: () => void;
  refresh: () => void;
}

const WorkContext = createContext<WorkContextValue | null>(null);

export function useWork(): WorkContextValue {
  const ctx = useContext(WorkContext);
  if (!ctx) throw new Error('useWork must be used inside a WorkProvider');
  return ctx;
}

export function WorkProvider({
  project,
  states,
  labels,
  cycles,
  modules,
  members,
  items,
  children,
}: Omit<WorkContextValue, 'openItem' | 'peekItemId' | 'closePeek' | 'refresh'> & {
  children: ReactNode;
}) {
  const router = useRouter();
  const [peekItemId, setPeekItemId] = useState<string | null>(null);
  const value = useMemo<WorkContextValue>(
    () => ({
      project,
      states,
      labels,
      cycles,
      modules,
      members,
      items,
      openItem: setPeekItemId,
      peekItemId,
      closePeek: () => setPeekItemId(null),
      refresh: () => router.refresh(),
    }),
    [project, states, labels, cycles, modules, members, items, peekItemId, router],
  );
  return <WorkContext.Provider value={value}>{children}</WorkContext.Provider>;
}
