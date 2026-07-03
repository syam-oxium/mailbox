# Accessibility Defect Policy (UI-A11Y-105)

Accessibility defects are tracked like any other defect, with an explicit severity, and **WCAG 2.2 AA
defects block release**.

## Severity → release impact

| Severity | Definition | Release impact |
| --- | --- | --- |
| **Blocker** | A core task (compose/reply, assign, resolve, search, admin quarantine) is impossible with keyboard or a screen reader, or an AA criterion fails on a primary surface. | **Blocks release.** |
| **Major** | A core task is possible but seriously impaired; AA failure on a secondary surface. | Blocks release unless a tracked, time-boxed waiver is signed by the a11y owner. |
| **Minor** | Cosmetic or non-AA nicety (e.g., AAA enhancement). | Scheduled; does not block. |

## Workflow

1. Every finding (automated, manual, AT, or user testing) is filed with: criterion, surface, repro,
   AT/browser, severity.
2. Blocker/Major AA defects are linked to the release checklist and must be **fixed or waived** before
   the release tag.
3. The open-defect list is reviewed at release sign-off; the count of open AA defects is recorded in
   the [ACR](./ACR-VPAT.md). Target at release: **0 open AA blockers/majors.**
4. Regression guard: each fixed defect gets a unit/component or browser test so it cannot silently
   return (ties the "none may regress" clause of UI-A11Y-001).
