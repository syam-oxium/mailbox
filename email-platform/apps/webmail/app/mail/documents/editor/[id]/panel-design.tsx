'use client';

/**
 * Design panel: the document's resolved theme (SYS-DAU-007). Preset cards preview their heading
 * style ("Aa"); every control edits the embedded theme directly, restyling the canvas live and
 * the rendered PDF at send time. Documents keep their styles even if presets change later —
 * the theme is a copy, not a reference.
 */

import { Button, cn } from '@email-platform/ui';
import {
  DEFAULT_THEME,
  THEME_PRESETS,
  type DocumentTheme,
  type ThemeFontFamily,
} from '@email-platform/doc-authoring/domain/theme';
import { useEditor } from './editor-context';

const FONT_LABEL: Record<ThemeFontFamily, string> = {
  helvetica: 'Helvetica (sans-serif)',
  times: 'Times (serif)',
  courier: 'Courier (monospace)',
};

const PREVIEW_STACK: Record<ThemeFontFamily, string> = {
  helvetica: "'Helvetica Neue', Arial, sans-serif",
  times: "Georgia, 'Times New Roman', serif",
  courier: "'Courier New', monospace",
};

export function DesignPanel() {
  const { doc, api } = useEditor();
  const theme = doc.theme ?? DEFAULT_THEME;
  const setTheme = (patch: Partial<DocumentTheme>, coalesceKey?: string) =>
    api.apply((d) => ({ ...d, theme: { ...(d.theme ?? DEFAULT_THEME), ...patch } }), coalesceKey);

  return (
    <div className="space-y-5">
      <header>
        <h3 className="text-sm font-semibold">Design</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Styles apply to the whole document — on the canvas now, and in the rendered PDF.
        </p>
      </header>

      <section>
        <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Themes
        </h4>
        <div className="grid grid-cols-3 gap-2">
          {THEME_PRESETS.map((preset) => {
            const active =
              theme.fontFamily === preset.theme.fontFamily &&
              theme.accentColor === preset.theme.accentColor &&
              theme.headingScale === preset.theme.headingScale;
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => api.apply((d) => ({ ...d, theme: { ...preset.theme } }))}
                aria-pressed={active}
                className={cn(
                  'flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 transition-colors',
                  active ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50',
                )}
              >
                <span
                  className="text-xl font-semibold leading-none"
                  style={{
                    fontFamily: PREVIEW_STACK[preset.theme.fontFamily],
                    color: preset.theme.accentColor,
                  }}
                >
                  Aa
                </span>
                <span className="text-[11px] text-muted-foreground">{preset.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Typography
        </h4>
        <label className="mb-1 block text-xs text-muted-foreground" htmlFor="theme-font">
          Font family
        </label>
        <select
          id="theme-font"
          value={theme.fontFamily}
          onChange={(e) => setTheme({ fontFamily: e.target.value as ThemeFontFamily })}
          className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
        >
          {(Object.keys(FONT_LABEL) as ThemeFontFamily[]).map((family) => (
            <option key={family} value={family}>
              {FONT_LABEL[family]}
            </option>
          ))}
        </select>

        <div className="mt-3 space-y-2.5">
          <RangeRow
            label="Heading size"
            value={theme.headingScale}
            min={0.8}
            max={1.6}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => setTheme({ headingScale: v }, 'theme-hscale')}
          />
          <RangeRow
            label="Body size"
            value={theme.bodySize}
            min={9}
            max={14}
            step={0.5}
            format={(v) => `${v} pt`}
            onChange={(v) => setTheme({ bodySize: v }, 'theme-body')}
          />
        </div>
      </section>

      <section>
        <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Colors
        </h4>
        <div className="flex items-center justify-between rounded-md border border-border px-2.5 py-2">
          <span className="text-sm">Accent (headings)</span>
          <input
            type="color"
            value={theme.accentColor}
            onChange={(e) => setTheme({ accentColor: e.target.value }, 'theme-accent')}
            aria-label="Accent colour"
            className="size-7 cursor-pointer rounded border border-border bg-transparent p-0"
          />
        </div>
      </section>

      <Button
        variant="outline"
        size="sm"
        className="w-full"
        onClick={() => api.apply((d) => ({ ...d, theme: null }))}
      >
        Reset to default
      </Button>
    </div>
  );
}

function RangeRow({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="mb-0.5 flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
    </div>
  );
}
