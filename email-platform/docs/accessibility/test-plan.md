# Accessibility & Cross-Browser Test Plan (UI-A11Y-002/101–104, UI-RWD-004, UI-XUX-005/006)

Three layers; all gate release.

## 1. Automated (every build, in CI — UI-A11Y-002)

- **axe-core** via `jest-axe` in component tests (`expectNoA11yViolations`) across webmail + admin.
- **Computed colour contrast** on the design tokens (`apps/webmail/test/contrast.test.ts`) — AA text
  ≥ 4.5:1, non-text ≥ 3:1, high-contrast theme ≥ 7:1.
- **Browser axe scan** (Playwright) over every primary route — see
  [`browser-tests/axe.spec.ts`](./browser-tests/axe.spec.ts).

## 2. Manual per release (UI-A11Y-101/103, UI-XUX-005/006)

- **Keyboard-only pass** of every core task (compose/reply, assign, resolve, search, label CRUD,
  admin quarantine release/deny) with no mouse. Scripted in
  [`browser-tests/keyboard.spec.ts`](./browser-tests/keyboard.spec.ts) and repeated by a human.
- **Zoom/reflow**: 200% and 400% zoom, 320px width, and the WCAG 1.4.12 text-spacing bookmarklet —
  no clipping or loss of function. Automated baseline in
  [`browser-tests/reflow.spec.ts`](./browser-tests/reflow.spec.ts).
- **Hover/focus parity**: confirm all hover info is available on focus/tap (UI-XUX-005).

## 3. Assistive technology per release (UI-A11Y-102)

Run the [screen-reader scripts](./screen-reader-scripts.md) on:

- Windows: **NVDA** + Firefox and **JAWS** + Chrome.
- Apple: **VoiceOver** + Safari (desktop) and **VoiceOver** iOS (responsive scope).
- Android: **TalkBack** + Chrome (responsive scope).

## Cross-browser matrix (UI-RWD-004)

| Surface | Chrome | Firefox | Safari | Edge | iOS Safari | Android Chrome |
| --- | --- | --- | --- | --- | --- | --- |
| Webmail core (compose/reply/assign/resolve) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Admin console | ✓ | ✓ | ✓ | ✓ | n/a | n/a |

## 4. Pre-major-release user testing (UI-A11Y-104)

Sessions with users who rely on screen readers, keyboard-only, and screen magnification before each
major release; findings logged per [`defect-policy.md`](./defect-policy.md).
