'use client';

import { useEffect, useState } from 'react';
import { Button } from '@email-platform/ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@email-platform/ui/dropdown-menu';
import { Monitor, Moon, Sun, Contrast } from 'lucide-react';
import { applyTheme, THEME_KEY, type ThemeChoice } from '@app/components/theme-controls';

const OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'hc', label: 'High contrast', icon: Contrast },
];

/**
 * Compact top-bar theme switcher (Doc-2 UI-A11Y-081). Shares storage + apply logic with the full
 * ThemeControls in Settings, so both stay in sync. The change is announced via aria-live.
 */
export function ThemeToggle() {
  const [theme, setTheme] = useState<ThemeChoice>('system');
  const [status, setStatus] = useState('');

  useEffect(() => {
    setTheme((localStorage.getItem(THEME_KEY) as ThemeChoice) || 'system');
  }, []);

  function choose(next: string) {
    const value = next as ThemeChoice;
    setTheme(value);
    localStorage.setItem(THEME_KEY, value);
    applyTheme(value);
    setStatus(`Theme set to ${value === 'hc' ? 'high contrast' : value}.`);
  }

  const Active = OPTIONS.find((o) => o.value === theme)?.icon ?? Monitor;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Change theme"
            className="text-muted-foreground hover:text-foreground"
          >
            <Active className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuLabel>Appearance</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuRadioGroup value={theme} onValueChange={choose}>
            {OPTIONS.map(({ value, label, icon: Icon }) => (
              <DropdownMenuRadioItem key={value} value={value} className="gap-2">
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
    </>
  );
}
