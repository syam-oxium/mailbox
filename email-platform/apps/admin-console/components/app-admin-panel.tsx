'use client';

import { useId, useState } from 'react';
import { Button, Input, Label } from '@email-platform/ui';

export interface AppAdminSettings {
  autoAssign: boolean;
  slaHours: number;
  businessHours: { start: string; end: string };
}

/**
 * App-admin subset (Doc-2 UI-ADM-004): members/auto-assignment/SLA/business-hours, role-gated so
 * non-permitted users cannot see or act on the controls (ties UI-SET-002).
 */
export function AppAdminPanel({
  canManage,
  initial,
  onSave,
}: {
  canManage: boolean;
  initial: AppAdminSettings;
  onSave?: (s: AppAdminSettings) => void;
}) {
  const ids = useId();
  const [s, setS] = useState<AppAdminSettings>(initial);

  if (!canManage) {
    return (
      <p
        role="note"
        className="rounded-2xl border border-dashed border-border bg-card/50 p-6 text-center text-sm text-muted-foreground"
      >
        You don’t have permission to manage app settings. Ask an administrator for the
        <strong className="text-foreground"> App admin</strong> role.
      </p>
    );
  }

  return (
    <form
      aria-label="App settings"
      onSubmit={(e) => {
        e.preventDefault();
        onSave?.(s);
      }}
      className="space-y-5"
    >
      <label className="flex items-center gap-3 rounded-lg bg-secondary/50 px-3 py-2.5 text-sm">
        <input
          type="checkbox"
          checked={s.autoAssign}
          onChange={(e) => setS({ ...s, autoAssign: e.target.checked })}
          className="size-4 rounded border-input accent-[hsl(var(--primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        Auto-assign new conversations round-robin
      </label>

      <div className="space-y-1.5">
        <Label htmlFor={`${ids}-sla`}>SLA target (hours)</Label>
        <Input
          id={`${ids}-sla`}
          type="number"
          min={1}
          value={s.slaHours}
          onChange={(e) => setS({ ...s, slaHours: Number(e.target.value) })}
          className="w-28"
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Business hours</legend>
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-start`}>Start</Label>
            <Input
              id={`${ids}-start`}
              type="time"
              value={s.businessHours.start}
              onChange={(e) =>
                setS({ ...s, businessHours: { ...s.businessHours, start: e.target.value } })
              }
              className="w-36"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-end`}>End</Label>
            <Input
              id={`${ids}-end`}
              type="time"
              value={s.businessHours.end}
              onChange={(e) =>
                setS({ ...s, businessHours: { ...s.businessHours, end: e.target.value } })
              }
              className="w-36"
            />
          </div>
        </div>
      </fieldset>

      <Button type="submit">Save app settings</Button>
    </form>
  );
}
