import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { registerServiceWorker } from '@app/components/pwa-register';

describe('PWA manifest + service worker (UI-RWD-003)', () => {
  it('ships a valid installable web app manifest', () => {
    const manifest = JSON.parse(
      readFileSync(resolve(__dirname, '../public/manifest.webmanifest'), 'utf8'),
    );
    expect(manifest.name).toBeTruthy();
    expect(manifest.start_url).toBe('/mail/Inbox');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true);
    expect(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
  });

  it('registers the service worker when supported', async () => {
    const register = vi.fn().mockResolvedValue({});
    await registerServiceWorker({ serviceWorker: { register } } as unknown as Navigator);
    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('no-ops gracefully when service workers are unsupported', () => {
    expect(registerServiceWorker({} as unknown as Navigator)).toBeUndefined();
  });
});
