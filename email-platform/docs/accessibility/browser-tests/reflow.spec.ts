import { test, expect } from '@playwright/test';

/** Reflow at 320px and 400% zoom with no horizontal scroll / clipping (Doc-2 UI-A11Y-103, UI-XUX-006). */
test('reflows to 320px width without a horizontal scrollbar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/mail/Inbox');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(overflow).toBe(true);
});

test('remains usable at 400% zoom (1280→320 effective CSS px)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 1024 });
  await page.goto('/mail/Inbox');
  // Primary navigation and main content are both reachable (stacked, not clipped).
  await expect(page.getByRole('navigation', { name: /mailbox folders/i })).toBeVisible();
  await expect(page.getByRole('main')).toBeVisible();
});

test('text-spacing override (WCAG 1.4.12) does not clip content', async ({ page }) => {
  await page.goto('/mail/Inbox');
  await page.addStyleTag({
    content:
      '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }',
  });
  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll('*')].some(
      (el) => el.scrollHeight > el.clientHeight + 2 && getComputedStyle(el).overflow === 'hidden',
    ),
  );
  expect(clipped).toBe(false);
});
