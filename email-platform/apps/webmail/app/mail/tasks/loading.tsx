import { ModulePageSkeleton } from '@app/components/skeletons';

/** Instant skeleton for the Tasks page. */
export default function TasksLoading() {
  return <ModulePageSkeleton cards={2} />;
}
