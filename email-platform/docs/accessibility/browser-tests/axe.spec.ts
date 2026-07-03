import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/** Full-page axe scan of every primary route (Doc-2 UI-A11Y-002). */
const routes = [
  '/mail/Inbox',
  '/mail/shared',
  '/mail/settings',
  '/mail/calendar',
  '/mail/contacts',
];

for (const route of routes) {
  test(`no WCAG A/AA violations on ${route}`, async ({ page }) => {
    await page.goto(route);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });
}
