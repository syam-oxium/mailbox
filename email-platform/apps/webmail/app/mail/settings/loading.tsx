import { ModulePageSkeleton } from '@app/components/skeletons';

/** Instant skeleton for the Settings page while its cards load. */
export default function SettingsLoading() {
  return <ModulePageSkeleton cards={4} />;
}
