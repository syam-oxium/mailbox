'use client';

import { useState } from 'react';

export interface NotificationItem {
  id: string;
  message: string;
  urgent: boolean;
  at: string;
}

export interface NotificationPrefs {
  muteNonUrgent: boolean;
  emailDigest: boolean;
}

/**
 * Notification center + preferences (Doc-2 UI-NOTIF-003, UI-A11Y-082): retains recent alerts and
 * lets users reduce/route notifications to lower cognitive load. Visible alerts respect the mute
 * preference; urgent alerts always show.
 */
export function NotificationCenter({
  items,
  prefs: initialPrefs,
  onPrefsChange,
}: {
  items: NotificationItem[];
  prefs?: NotificationPrefs;
  onPrefsChange?: (p: NotificationPrefs) => void;
}) {
  const [prefs, setPrefs] = useState<NotificationPrefs>(
    initialPrefs ?? { muteNonUrgent: false, emailDigest: false },
  );

  function update(patch: Partial<NotificationPrefs>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    onPrefsChange?.(next);
  }

  const visible = items.filter((i) => i.urgent || !prefs.muteNonUrgent);

  return (
    <section aria-labelledby="notif-h" className="space-y-3">
      <h2 id="notif-h" className="text-sm font-semibold">
        Notifications
      </h2>

      <fieldset className="space-y-1">
        <legend className="text-xs font-medium text-muted-foreground">Preferences</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={prefs.muteNonUrgent}
            onChange={(e) => update({ muteNonUrgent: e.target.checked })}
          />
          Mute non-urgent notifications
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={prefs.emailDigest}
            onChange={(e) => update({ emailDigest: e.target.checked })}
          />
          Send a daily email digest instead
        </label>
      </fieldset>

      <ul aria-label="Recent notifications" className="space-y-1">
        {visible.length === 0 ? (
          <li className="text-sm text-muted-foreground">You’re all caught up.</li>
        ) : (
          visible.map((n) => (
            <li key={n.id} className="flex items-baseline gap-2 text-sm">
              {n.urgent ? (
                <span className="rounded bg-warning px-1 text-xs font-semibold text-warning-foreground">
                  Urgent
                </span>
              ) : null}
              <span>{n.message}</span>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
