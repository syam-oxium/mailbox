# Grovia UI — Usage & Accessibility Notes

Satisfies **UI-DS-008** (components documented with usage, do/don't, and accessibility notes) and
records how the design system delivers the cross-cutting **UI-DS** guarantees. Components are built
on Radix primitives and shadcn architecture; tokens live in `src/styles/globals.css` and
`tailwind-preset.ts`.

## Cross-cutting guarantees

| Token / behaviour | Where | Requirement |
| --- | --- | --- |
| Colour tokens defined as HSL with light + dark sets | `globals.css` (`:root`, `.dark`) | UI-DS-001 |
| Typography scale / spacing tokens | `tailwind-preset.ts` | UI-DS-002 |
| Visible focus ring (`--ring`, `focus-visible:ring-2`) on every interactive component | `globals.css`, `button.tsx`, `input.tsx` | UI-DS-004, UI-A11Y-026 |
| Minimum target size ≥ 24px (smallest control is `h-9` / `size-9` = 36px) | `button.tsx` size variants | UI-DS-007, UI-A11Y-043 |
| `prefers-reduced-motion` honoured globally; motion is purposeful | app `globals.css` utilities layer | UI-DS-006, UI-PRIN-008, UI-A11Y-019 |
| Skip link visible on focus, jumps to `#main` | app `globals.css` `.skip-link` + layouts | UI-A11Y-010, UI-SHELL-001 |

## Primitive do / don't

### Button (`button.tsx`)
- **Do** give icon-only buttons an `aria-label`; pair status colour with text/icon.
- **Don't** rely on colour alone to convey state.
- A11y: focus-visible ring, 36px min height, `[&_svg]:size-4` icons are `aria-hidden` by caller.

### Dialog (`dialog.tsx`)
- **Do** always provide `DialogTitle` (+ `DialogDescription` where helpful).
- **Don't** trap focus manually — Radix manages focus return and `Esc` close.

### Input / Label / Field (`input.tsx`, `label.tsx`, `field.tsx`)
- **Do** associate every input with a `<Label htmlFor>` or `aria-label`.
- **Don't** use placeholder as the only label.

### Listbox / Combobox / Command (`combobox.tsx`, `command.tsx`)
- **Do** use `role="option"` + `aria-selected`; announce selection via a polite live region.
- **Don't** make options reachable by mouse only — they are keyboard operable.

### Alert / status (`alert.tsx`)
- **Do** use `role="alert"` for errors (assertive) and `role="status"` for polite updates.
- **Don't** wrap everything in `aria-live="assertive"` (UI-RISK-06 / UI-NOTIF-001 politeness).

## App-level accessible patterns (consume these primitives)

- `state-views.tsx` — Loading (busy status), Error (alert + recovery), Empty (heading + action), Offline.
- `search-box.tsx` — labelled search, live result count, non-colour highlight.
- `label-chips.tsx` — text-named chips + multi-selectable listbox picker.
- `keyboard-shortcuts.tsx` — discoverable shortcut reference; single-key shortcuts require a modifier / remappable (2.1.4).

All of the above are covered by component + `axe-core` tests under `apps/*/test/`.
