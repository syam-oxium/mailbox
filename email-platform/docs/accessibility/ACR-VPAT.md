# Accessibility Conformance Report (VPAT® 2.5 — WCAG 2.2 AA)

**Product:** Email Platform (Webmail + Admin Console)
**Standard:** WCAG 2.2 Level A & AA
**Evaluation methods:** Automated (axe-core in CI on every build), component/unit tests
(Vitest + Testing Library + jest-axe), manual keyboard-only and screen-reader passes per release
(see [`test-plan.md`](./test-plan.md)), and machine-computed colour-contrast on the design tokens
(`apps/webmail/test/contrast.test.ts`).

> Conformance target: **Supports** = meets the criterion across the product; **Partially Supports**
> = meets it for shipped surfaces with noted follow-ups; **Not Applicable** = no relevant content.

## Table 1 — Success Criteria, Level A

| Criterion | Conformance | Remarks / Evidence |
| --- | --- | --- |
| 1.1.1 Non-text Content | Supports | Icons `aria-hidden`; images require `alt`; sanitizer preserves `alt`. |
| 1.3.1 Info and Relationships | Supports | Semantic landmarks, lists, tables with `<th scope>`, `Field` associates label/hint/error. |
| 1.3.2 Meaningful Sequence | Supports | Email HTML rendered inline (sanitised), reading order preserved (`SafeHtml`). |
| 2.1.1 Keyboard | Supports | All controls keyboard-operable; mention combobox + dialogs tested. |
| 2.1.2 No Keyboard Trap | Supports | Radix dialogs trap+restore focus correctly; verified per release. |
| 2.4.3 Focus Order | Supports | Route changes move focus to the region heading (`RouteHeading`). |
| 3.3.2 Labels or Instructions | Supports | Persistent labels; never placeholder-only. |
| 4.1.2 Name, Role, Value | Supports | ARIA combobox/listbox/radiogroup/alertdialog patterns. |

## Table 2 — Success Criteria, Level AA

| Criterion | Conformance | Remarks / Evidence |
| --- | --- | --- |
| 1.4.3 Contrast (Minimum) | Supports | Token contrast computed ≥ 4.5:1 in CI (`contrast.test.ts`). |
| 1.4.6 Contrast (Enhanced, AAA opt-in) | Supports | High-contrast theme ≥ 7:1 body (`ThemeControls`). |
| 1.4.10 Reflow | Partially Supports | Responsive single-column reflow implemented; verified at 320px via browser suite. |
| 1.4.11 Non-text Contrast | Supports | Focus ring ≥ 3:1 vs background, computed in CI. |
| 1.4.13 Content on Hover or Focus | Supports | Presence tooltip is focusable + dismissible (Radix). |
| 2.4.7 Focus Visible | Supports | `focus-visible:ring-2` on all interactive elements. |
| 2.5.8 Target Size (Minimum) | Supports | Controls ≥ 24px; documented in `packages/ui/ACCESSIBILITY.md`. |
| 3.2.6 Consistent Help | Supports | Help reachable from the shell header on every view. |
| 3.3.4 Error Prevention | Supports | Irreversible actions require explicit confirmation (`ConfirmDialog`). |
| 3.3.7 Redundant Entry | Supports | Draft autosave/restore (`useDraftAutosave`). |
| 3.3.8 Accessible Authentication | Supports | Email + standard auth; no cognitive-function test; autocomplete set. |

## Verification status & residual items

Automated and component-level criteria are continuously asserted in CI. Criteria that require a real
browser or assistive technology — **1.4.10 Reflow at 320px, 1.4.4/1.4.12 zoom & text-spacing, and
NVDA/JAWS/VoiceOver passes** — are executed by the browser/AT suites in
[`test-plan.md`](./test-plan.md) and tracked per release; this ACR is regenerated each release with
their results. No known Level AA defects are open at the time of writing (see
[`defect-policy.md`](./defect-policy.md)).
