import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeControls, applyTheme, applyDensity } from '@app/components/theme-controls';
import { expectNoA11yViolations } from './axe';

describe('ThemeControls (UI-A11Y-081 / UI-SET-003)', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    delete document.documentElement.dataset.density;
  });

  it('applies the high-contrast theme class to the document root', () => {
    applyTheme('hc');
    expect(document.documentElement.classList.contains('hc')).toBe(true);
    applyTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.classList.contains('hc')).toBe(false);
  });

  it('applies a density data attribute', () => {
    applyDensity('compact');
    expect(document.documentElement.dataset.density).toBe('compact');
  });

  it('renders grouped, labelled theme + density controls and switches to high contrast', async () => {
    const { container } = render(<ThemeControls />);
    const hc = screen.getByRole('radio', { name: 'High contrast' });
    fireEvent.click(hc);
    expect(document.documentElement.classList.contains('hc')).toBe(true);
    expect(localStorage.getItem('ep-theme')).toBe('hc');

    fireEvent.click(screen.getByRole('radio', { name: 'Compact' }));
    expect(document.documentElement.dataset.density).toBe('compact');

    await expectNoA11yViolations(container);
  });
});
