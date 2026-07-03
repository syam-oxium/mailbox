# Grovia UI

A warm, premium **component library & design system** built with **Next.js 14**, **Tailwind CSS**, and **Radix UI** — following the [shadcn/ui](https://ui.shadcn.com) architecture exactly (own-your-code components, `cn` helper, CVA variants, CSS-variable theming).

The aesthetic: a **warm cream canvas**, **white floating cards** with soft diffuse shadows, **black pill buttons**, a **signature soft-yellow highlight**, large radii, and pastel data colors — inspired by the "Grovia" reference design.

---

## ✨ Design tokens

All theming lives in CSS variables in [`app/globals.css`](app/globals.css) and is exposed through Tailwind in [`tailwind.config.ts`](tailwind.config.ts).

| Token | Light | Role |
| --- | --- | --- |
| `--background` | warm cream | page canvas |
| `--card` | white | floating surfaces |
| `--foreground` | near-black | text & headings |
| `--muted-foreground` | warm gray | secondary text |
| `--primary` | black | pill buttons, active states |
| `--secondary` | warm light gray | input fills, pill bars |
| `--accent` | warm hover | menu/row hover |
| `--highlight` | **soft yellow** | brand accent (selected rows, badges) |
| `--chart-1…5` | yellow / sky / rose / orange / violet | data viz |

**Radii** — cards/menus/dialogs `rounded-xl`, inputs/triggers `rounded-[12px]`, buttons/badges/avatars `rounded-full`.
**Shadows** — `shadow-soft`, `shadow-card`, `shadow-float`, `shadow-pill` (custom utilities).
**Type** — [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus+Jakarta+Sans) (display/body) + JetBrains Mono.

Dark mode is included (`class` strategy, warm charcoal) via `next-themes`.

---

## 📁 Folder structure (shadcn layout)

```
.
├── app/
│   ├── globals.css          # design tokens (light + dark)
│   ├── layout.tsx           # fonts, ThemeProvider, Toasters, TooltipProvider
│   ├── page.tsx             # Grovia landing page (hero, integrations, features…)
│   └── components/page.tsx  # exhaustive live component gallery
├── components/
│   ├── ui/                  # the component library (one file per primitive)
│   ├── site/                # marketing blocks (hero, integrations, nav, footer…)
│   ├── gallery/             # live demos grouped by category
│   └── theme-provider.tsx
├── hooks/
│   ├── use-mobile.ts
│   └── use-toast.ts
├── lib/
│   └── utils.ts             # cn()
├── components.json          # shadcn CLI config
└── tailwind.config.ts
```

---

## 🚀 Getting started

```bash
npm install
npm run dev          # http://localhost:3000  → landing
                     # http://localhost:3000/components → full gallery
npm run build        # production build
npm run typecheck    # tsc --noEmit
```

---

## 🧩 Components

A complete shadcn-parity roster (48+), each restyled to Grovia:

**Forms** — Button, Input, Textarea, Label, Select, Checkbox, Radio Group, Switch, Slider, Form (react-hook-form + zod), Input OTP, Toggle, Toggle Group, Combobox, Calendar / Date Picker.

**Overlays** — Dialog, Alert Dialog, Sheet, Drawer, Popover, Hover Card, Tooltip, Dropdown Menu, Context Menu, Menubar, Navigation Menu, Command (⌘K), Tabs.

**Data** — Table, Data Table (TanStack), Card, Avatar, Accordion, Badge, Progress, Skeleton, Breadcrumb, Pagination, Separator, Aspect Ratio, Scroll Area, Carousel, Chart (Recharts), Sidebar, Resizable, Collapsible.

**Feedback** — Alert, Toast, Sonner.

Usage mirrors shadcn/ui exactly:

```tsx
import { Button } from "@/components/ui/button";

export function Example() {
  return <Button>Get started</Button>;          // → the Grovia black pill
}
```

---

## 🛠 Built with

Next.js · Tailwind CSS · Radix UI · class-variance-authority · lucide-react · Recharts · TanStack Table · react-hook-form · zod · cmdk · vaul · embla-carousel · sonner.
