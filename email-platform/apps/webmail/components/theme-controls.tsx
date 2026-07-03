'use client';

import { useEffect, useState } from 'react';
import { cn } from '@email-platform/ui';

export type ThemeChoice = 'system' | 'light' | 'dark' | 'hc';
export type DensityChoice = 'comfortable' | 'compact';

export const THEME_KEY = 'ep-theme';
export const DENSITY_KEY = 'ep-density';

export function applyTheme(theme: ThemeChoice): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove('dark', 'hc');
  const systemDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)')?.matches === true;
  if (theme === 'dark' || (theme === 'system' && systemDark)) root.classList.add('dark');
  if (theme === 'hc') root.classList.add('hc');
}

export function applyDensity(density: DensityChoice): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.density = density;
}

/**
 * Theme + density controls (Doc-2 UI-A11Y-081, UI-SET-003): user-controllable theme including a
 * dedicated high-contrast theme, and a density toggle. Choices persist and are announced.
 */
export function ThemeControls() {
  const [theme, setTheme] = useState<ThemeChoice>('system');
  const [density, setDensity] = useState<DensityChoice>('comfortable');
  const [status, setStatus] = useState('');

  useEffect(() => {
    const t = (localStorage.getItem(THEME_KEY) as ThemeChoice) || 'system';
    const d = (localStorage.getItem(DENSITY_KEY) as DensityChoice) || 'comfortable';
    setTheme(t);
    setDensity(d);
    applyTheme(t);
    applyDensity(d);
  }, []);

  function chooseTheme(next: ThemeChoice) {
    setTheme(next);
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
    setStatus(`Theme set to ${next === 'hc' ? 'high contrast' : next}.`);
  }

  function chooseDensity(next: DensityChoice) {
    setDensity(next);
    localStorage.setItem(DENSITY_KEY, next);
    applyDensity(next);
    setStatus(`Density set to ${next}.`);
  }

  const segment = (selected: boolean) =>
    cn(
      'flex cursor-pointer items-center justify-center rounded-lg px-3 py-2 text-sm font-medium transition-colors',
      'focus-within:ring-2 focus-within:ring-ring',
      selected
        ? 'bg-card text-foreground shadow-soft'
        : 'text-muted-foreground hover:text-foreground',
    );

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Theme</legend>
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-secondary/60 p-1 sm:grid-cols-4">
          {(['system', 'light', 'dark', 'hc'] as const).map((t) => (
            <label key={t} className={segment(theme === t)}>
              <input
                type="radio"
                name="theme"
                value={t}
                checked={theme === t}
                onChange={() => chooseTheme(t)}
                className="sr-only"
              />
              {t === 'hc' ? 'High contrast' : t.charAt(0).toUpperCase() + t.slice(1)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Density</legend>
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-secondary/60 p-1">
          {(['comfortable', 'compact'] as const).map((d) => (
            <label key={d} className={segment(density === d)}>
              <input
                type="radio"
                name="density"
                value={d}
                checked={density === d}
                onChange={() => chooseDensity(d)}
                className="sr-only"
              />
              {d.charAt(0).toUpperCase() + d.slice(1)}
            </label>
          ))}
        </div>
      </fieldset>
      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
    </div>
  );
}
