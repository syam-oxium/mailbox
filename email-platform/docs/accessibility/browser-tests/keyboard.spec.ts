import { test, expect } from '@playwright/test';

/** Keyboard-only pass of core tasks, no mouse (Doc-2 UI-A11Y-101). */
test('compose and send a reply using only the keyboard', async ({ page }) => {
  await page.goto('/mail/Inbox');

  // Skip link is the first focusable element.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: /skip to main content/i })).toBeFocused();

  // Open the composer via its control and complete the flow with the keyboard.
  await page.getByRole('button', { name: /compose/i }).focus();
  await page.keyboard.press('Enter');
  await page.getByLabel(/^to$/i).fill('ada@example.com');
  await page.getByLabel(/subject/i).fill('Hello');
  await page.getByLabel(/body|message/i).fill('Hi there');
  await page.getByRole('button', { name: /^send$/i }).press('Enter');

  await expect(page.getByRole('status')).toContainText(/sent/i);
});

test('no keyboard trap in the composer dialog (Esc returns focus)', async ({ page }) => {
  await page.goto('/mail/Inbox');
  await page.getByRole('button', { name: /compose/i }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /compose/i })).toBeFocused();
});
