# CLAUDE.md — Grovia UI

Guidance for Claude (and humans) working in this repo. Read this first.

> **Grovia UI** is a warm, premium **component library + design system** built with **Next.js 14 (App Router)**, **Tailwind CSS v3**, and **Radix UI**, following the **shadcn/ui architecture** (own-your-code components, `cn` helper, CVA variants, CSS-variable theming). It ships a marketing landing page, a live component gallery, a real dashboard app, and a full shadcn-style documentation site — all in the "Grovia" aesthetic.

---

## Commands

```bash
npm run dev        # next dev → http://localhost:3000
npm run build      # next build (production; static-generates all routes)
npm run start      # serve the production build
npm run lint       # next lint
npm run typecheck  # tsc --noEmit
```

**Always verify changes with `npm run typecheck` and `npm run build` before declaring done.** The build static-generates every route (incl. all 64 `/docs/components/[slug]` pages via SSG), so it catches RSC/client-boundary errors that `tsc` misses. To preview live, use the launch config `.claude/launch.json` (server name `grovia`, port 3000).

---

## Tech stack

Next.js 14.2 (App Router, RSC) · React 18 · TypeScript (strict) · Tailwind CSS v3.4 + `tailwindcss-animate` · Radix UI primitives · `class-variance-authority` · `clsx` + `tailwind-merge` (`cn`) · `lucide-react` · `next-themes` (light/dark) · Recharts · `@tanstack/react-table` · `react-hook-form` + `zod` · `cmdk` · `vaul` · `embla-carousel-react` · `react-day-picker` **v8** + `date-fns` v3 · `input-otp` · `react-resizable-panels` · `sonner`. Font: **Plus Jakarta Sans** (display/body) + JetBrains Mono, via `next/font`.

---

## Folder structure

```
app/
  layout.tsx              # fonts, ThemeProvider, Toasters, TooltipProvider
  globals.css             # ⭐ design tokens (light + dark) — the design DNA
  page.tsx                # marketing landing (Grovia hero/integrations/feature-tabs)
  components/page.tsx     # live component gallery (6 tabbed sections)
  dashboard/             # a real web app (SidebarProvider shell + 6 routes)
    layout.tsx · page.tsx (kanban) · analytics · team · messages · tasks · settings
  docs/                  # shadcn-style documentation site
    layout.tsx           # sidebar + content shell
    page.tsx             # Introduction · installation · theming · dark-mode
    components/page.tsx   # components index
    components/[slug]/page.tsx  # ⭐ dynamic per-component doc page (SSG)
components/
  ui/                    # ⭐ the component library — 66 files, one per primitive
  site/                  # landing-page blocks (hero, integrations, site-header, footer…)
  gallery/               # live demo sections for /components (forms/overlays/data/feedback/more/chat)
  app/                   # dashboard pieces (app-sidebar, dashboard-header, kanban-board)
  docs/                  # docs infra: docs-sidebar, code-block, component-preview, toc, demo-registry, demos/<slug>.tsx
  theme-provider.tsx
hooks/                   # use-mobile.ts, use-toast.ts
lib/
  utils.ts               # cn(), formatCompact()
  registry.ts            # ⭐ docs source of truth (component list, descriptions, deps)
  get-demo-source.ts     # server-only fs read of a demo's source for the Code tab
components.json          # shadcn CLI config
tailwind.config.ts       # tokens → Tailwind, custom shadows/keyframes
```

`@/*` path alias maps to the project root (e.g. `@/components/ui/button`, `@/lib/utils`, `@/hooks/use-toast`).

---

## Design system — "Grovia" (CRITICAL: keep components on-brand)

The aesthetic: **warm cream canvas, white floating cards with soft diffuse shadows, black pill buttons, a signature soft-yellow highlight, large radii, pastel data colors.** All theming is CSS variables in `app/globals.css`, exposed to Tailwind in `tailwind.config.ts`. **Never hardcode hex — use the token classes.**

Key tokens (Tailwind classes): `bg-background` (warm cream), `bg-card` (white), `text-foreground` (near-black), `text-muted-foreground` (warm gray), `bg-primary`/`text-primary-foreground` (BLACK pill / white), `bg-secondary` (warm light-gray fill), `bg-accent` (warm hover), **`bg-highlight`/`text-highlight-foreground` (the signature soft yellow)**, `border-border`, `ring-ring`, `destructive`/`success`/`warning`, `chart-1..chart-5` (pastels). Full warm **dark theme** under `.dark`.

House rules applied consistently across all components:
- **Radii:** cards/menus/popovers/dialogs/sheets = `rounded-xl`; inputs/selects/triggers = `rounded-[12px]`; buttons/badges/pills/avatars = `rounded-full`; small chips/menu-items = `rounded-lg`. Base `--radius: 0.875rem`.
- **Shadows (custom utilities):** floating surfaces (popover, dropdown, dialog, tooltip-exception, hover-card, select, menubar, context-menu, command) = `shadow-float`; cards = `shadow-card`; subtle/raised = `shadow-soft`/`shadow-sm`; black pills = `shadow-pill`.
- **Buttons are pills** (`rounded-full`), default variant = black; the hero CTA puts a white circle + `ArrowRight` inside the pill.
- **Active/brand states** use `bg-highlight` where it should pop (selected tab, highlighted table row, active sidebar item, calendar selected day); functional checked states (checkbox/radio/switch/slider/progress) use `bg-primary`.
- **Tooltip content is dark** (`bg-primary text-primary-foreground`) for contrast; all other overlays are `bg-popover`.
- Decorative utilities: `.bg-plus-grid`, `.bg-paper`, `.scrollbar-soft`, `.text-balance`.

---

## Component conventions (shadcn-style)

- One component family per file in `components/ui/`. `"use client"` at the top for anything stateful or using a Radix client primitive.
- Import `cn` from `@/lib/utils`. Use **CVA** for variant-bearing components and export the `xxxVariants` alongside.
- Use `React.forwardRef` + `displayName` where shadcn does. Match shadcn's public API/export names so usage is familiar.
- Use Radix primitives where shadcn does; keep Radix `data-[state=…]:animate-…` classes (wired in `tailwind.config.ts`).
- Accessibility: keyboard + ARIA via Radix; visible `focus-visible:ring-2 focus-visible:ring-ring`.
- **Contrast: must pass WCAG AA (≥4.5:1).** See gotcha below — pastel/tinted "soft" variants need explicitly darkened text in light mode **and** a `dark:` text override.

---

## Adding a new component (full checklist)

1. Create `components/ui/<slug>.tsx` following the conventions + design tokens above. Read `button.tsx`, `card.tsx`, `input.tsx` first to match tokens exactly.
2. Add an entry to `lib/registry.ts` → `components[]` (`{ slug, name, description, dependencies? }`). The list is alphabetical and drives the docs sidebar, index, prev/next, and `generateStaticParams`.
3. Create a demo `components/docs/demos/<slug>.tsx` — `"use client"`, **default export** named `<PascalCaseSlug>Demo`, a single clean working example.
4. Regenerate the demo map (deterministic — don't hand-edit):
   ```bash
   node -e 'const fs=require("fs");const d="components/docs/demos";const s=fs.readdirSync(d).filter(f=>f.endsWith(".tsx")).map(f=>f.replace(/\.tsx$/,"")).sort();const id=x=>x.split("-").map(p=>p[0].toUpperCase()+p.slice(1)).join("")+"Demo";let o="import type { ComponentType } from \"react\";\n\n";for(const x of s)o+=`import ${id(x)} from \"@/components/docs/demos/${x}\";\n`;o+="\n/** Maps a component slug to its live documentation demo. */\nexport const demoRegistry: Record<string, ComponentType> = {\n";for(const x of s)o+=`  \"${x}\": ${id(x)},\n`;o+="};\n";fs.writeFileSync("components/docs/demo-registry.tsx",o);'
   ```
5. (Optional) Demonstrate it in a `components/gallery/*` section and on the relevant `/components` tab.
6. `npm run typecheck && npm run build`.

The per-component doc page (`app/docs/components/[slug]/page.tsx`) auto-renders title/description/Preview/Code/Installation/Usage/prev-next/TOC from the registry + demo + `lib/get-demo-source.ts` (which reads the demo file's raw source for the **Code** tab). No per-component page authoring needed.

---

## Routes

`/` landing · `/components` gallery (tabs: Forms, Overlays, Data, Feedback, More, Chat) · `/dashboard` (+ `/analytics`, `/team`, `/messages`, `/tasks`, `/settings`) · `/docs` (+ `/installation`, `/theming`, `/dark-mode`) · `/docs/components` index · `/docs/components/[slug]` (64 component pages, SSG).

---

## Gotchas & lessons learned

- **CVA variant key vs HTML attribute collision.** A CVA variant named `color` or `role` clashes with `React.HTMLAttributes` (`color: string`, `role: AriaRole`). Fix the props interface by omitting the colliding key: `marker.tsx` uses `Omit<React.HTMLAttributes<HTMLSpanElement>, "color">` (CVA `color` variant); `message.tsx` uses `Omit<React.HTMLAttributes<HTMLDivElement>, "role">` (CVA `role` variant).
- **Soft/tinted badge & marker variants must set AA text colors per theme.** Using a token directly (e.g. `text-success`, `text-chart-2`) on a light tint fails AA and is invisible in dark mode. Pattern (see `badge.tsx`): `bg-success/15 text-[hsl(152_64%_23%)] dark:bg-success/25 dark:text-[hsl(150_52%_66%)]`.
- **`react-day-picker` is pinned to v8** (`calendar.tsx` uses the v8 API); do not bump to v9 without rewriting the calendar.
- **`lib/get-demo-source.ts` uses `fs`** at build time for SSG — keep it server-only (no `"use client"`, only imported by the server `[slug]` page). Do not add `import "server-only"` (package not installed; `fs` already enforces server-only).
- **`components/docs/demo-registry.tsx` is generated** — regenerate with the snippet above after adding/removing demos; don't hand-edit.
- Radix tab/menu triggers don't switch on a bare synthetic `.click()` in automated checks — dispatch `pointerdown`+`mousedown`+`mouseup`+`click`.
- The `toast` component must export the `ToastProps` and `ToastActionElement` types (consumed by `hooks/use-toast.ts`). `Toaster` (Radix viewport) and `Sonner` are both mounted in `app/layout.tsx`.

---

## Workflow / agent guidance

This project was built with parallel sub-agent workflows (component fan-out → build/typecheck verify → fix). When making broad, repetitive changes (touching many `components/ui/*` or `components/docs/demos/*` files), prefer a **Workflow** fan-out with **one strict style contract** shared by every agent + the north-star files (`button.tsx`, `card.tsx`, `input.tsx`) so styling never drifts. Always finish with a `tsc` + `next build` verification pass and fix any errors before reporting done.
