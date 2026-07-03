import axe from 'axe-core';
import { expect } from 'vitest';

/**
 * Run axe-core against a container and assert zero WCAG 2.2 A/AA violations.
 * Used to CI-gate accessibility per Doc-2 UI-A11Y-002/100.
 */
export async function expectNoA11yViolations(container: HTMLElement): Promise<void> {
  const results = await axe.run(container, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
  });
  if (results.violations.length > 0) {
    const summary = results.violations
      .map((v) => `- ${v.id} (${v.impact}): ${v.help} [${v.nodes.length} node(s)]`)
      .join('\n');
    throw new Error(`Accessibility violations found:\n${summary}`);
  }
  expect(results.violations).toHaveLength(0);
}
