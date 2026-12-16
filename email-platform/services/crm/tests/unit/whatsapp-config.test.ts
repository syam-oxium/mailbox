import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  DynamicWhatsAppGateway,
  FileWhatsAppSettingsStore,
  InMemoryWhatsAppSettingsStore,
  WhatsAppConfig,
  validateWhatsAppCredential,
} from '../../src/index';

const ENV_ALL = {
  WHATSAPP_PHONE_NUMBER_ID: '111',
  WHATSAPP_ACCESS_TOKEN: 'env-token-1234',
  WHATSAPP_APP_SECRET: 'env-secret',
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: 'env-verify',
};

describe('WhatsAppConfig precedence', () => {
  it('is unconfigured when nothing is saved and no env vars are set', () => {
    const config = new WhatsAppConfig(new InMemoryWhatsAppSettingsStore(), {});
    expect(config.gatewayConfig()).toBeNull();
    expect(config.status().every((s) => s.source === null && s.preview === null)).toBe(true);
  });

  it('falls back to environment variables', () => {
    const config = new WhatsAppConfig(new InMemoryWhatsAppSettingsStore(), ENV_ALL);
    expect(config.gatewayConfig()).toMatchObject({
      phoneNumberId: '111',
      accessToken: 'env-token-1234',
    });
    expect(config.status().every((s) => s.source === 'env')).toBe(true);
  });

  it('prefers a saved value over its env var, and clear() falls back again', async () => {
    const config = new WhatsAppConfig(new InMemoryWhatsAppSettingsStore(), ENV_ALL);
    await config.save('accessToken', 'saved-token-abcd');
    expect(config.gatewayConfig()?.accessToken).toBe('saved-token-abcd');
    expect(config.status().find((s) => s.key === 'accessToken')?.source).toBe('saved');

    await config.clear('accessToken');
    expect(config.gatewayConfig()?.accessToken).toBe('env-token-1234');
    expect(config.status().find((s) => s.key === 'accessToken')?.source).toBe('env');
  });

  it('exposes the effective webhook secrets', async () => {
    const config = new WhatsAppConfig(new InMemoryWhatsAppSettingsStore(), {});
    expect(config.appSecret()).toBeUndefined();
    await config.save('appSecret', 'saved-secret');
    await config.save('webhookVerifyToken', 'saved-verify');
    expect(config.appSecret()).toBe('saved-secret');
    expect(config.webhookVerifyToken()).toBe('saved-verify');
  });

  it('masks secrets in status previews but shows the phone number id in full', async () => {
    const config = new WhatsAppConfig(new InMemoryWhatsAppSettingsStore(), {});
    await config.save('phoneNumberId', '123456789012345');
    await config.save('accessToken', 'saved-token-abcd');
    const byKey = new Map(config.status().map((s) => [s.key, s]));
    expect(byKey.get('phoneNumberId')?.preview).toBe('123456789012345');
    expect(byKey.get('accessToken')?.preview).toBe('••••abcd');
    expect(byKey.get('accessToken')?.preview).not.toContain('saved-token');
  });
});

describe('validateWhatsAppCredential', () => {
  it('trims and accepts a normal value', () => {
    expect(validateWhatsAppCredential('accessToken', '  tok-123  ')).toBe('tok-123');
  });

  it('rejects empties, internal whitespace, oversized values, and non-numeric phone ids', () => {
    expect(() => validateWhatsAppCredential('accessToken', '   ')).toThrow(/Enter a value/);
    expect(() => validateWhatsAppCredential('accessToken', 'a b')).toThrow(/spaces/);
    expect(() => validateWhatsAppCredential('accessToken', 'x'.repeat(600))).toThrow(/too long/);
    expect(() => validateWhatsAppCredential('phoneNumberId', '+15551234567')).toThrow(
      /digits only/,
    );
  });
});

describe('DynamicWhatsAppGateway', () => {
  it('flips configured as credentials are saved — no reconstruction needed', async () => {
    const config = new WhatsAppConfig(new InMemoryWhatsAppSettingsStore(), {});
    const gateway = new DynamicWhatsAppGateway(() => config.gatewayConfig());
    expect(gateway.configured).toBe(false);
    await expect(gateway.sendText({ to: '1', text: 'hi' })).rejects.toThrow(/not connected/);

    await config.save('phoneNumberId', '123');
    expect(gateway.configured).toBe(false);
    await config.save('accessToken', 'tok-abcdef');
    expect(gateway.configured).toBe(true);
  });
});

describe('FileWhatsAppSettingsStore', () => {
  it('round-trips, restricts the file to 0600, and is visible to a second instance', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'crm-settings-'));
    const path = join(dir, 'whatsapp-settings.json');

    const store = new FileWhatsAppSettingsStore(path);
    expect(store.load()).toEqual({});
    await store.save({ phoneNumberId: '123', accessToken: 'tok-abcdef' });

    expect(statSync(path).mode & 0o777).toBe(0o600);
    // The raw file holds only known keys as strings — the shape parseSaved… hydrates.
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
      phoneNumberId: '123',
      accessToken: 'tok-abcdef',
    });

    // A separate instance (another process/bundle in production) sees the same saved values.
    const second = new FileWhatsAppSettingsStore(path);
    expect(second.load()).toEqual({ phoneNumberId: '123', accessToken: 'tok-abcdef' });
  });

  it('drops unknown keys and non-string values from a foreign file shape', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'crm-settings-')), 'whatsapp-settings.json');
    writeFileSync(path, JSON.stringify({ phoneNumberId: '123', accessToken: 42, other: 'x' }));
    expect(new FileWhatsAppSettingsStore(path).load()).toEqual({ phoneNumberId: '123' });
  });

  it('treats unparseable JSON as nothing saved, without logging its contents', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'crm-settings-')), 'whatsapp-settings.json');
    writeFileSync(path, 'EAAB-not-json');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const config = new WhatsAppConfig(new FileWhatsAppSettingsStore(path), ENV_ALL);
      // Env fallback still works, and the admin can repair the file by saving again.
      expect(config.gatewayConfig()?.accessToken).toBe('env-token-1234');
      await config.save('accessToken', 'saved-token-abcd');
      expect(config.gatewayConfig()?.accessToken).toBe('saved-token-abcd');
      expect(logged).toHaveBeenCalled();
      expect(JSON.stringify(logged.mock.calls)).not.toContain('EAAB');
    } finally {
      logged.mockRestore();
    }
  });

  it('keeps accepting saves after one write fails', async () => {
    const blocker = join(mkdtempSync(join(tmpdir(), 'crm-settings-')), 'crm');
    const store = new FileWhatsAppSettingsStore(join(blocker, 'whatsapp-settings.json'));
    // A file where the directory should go makes mkdir fail.
    const config = new WhatsAppConfig(store, {});
    const failing = vi.spyOn(store, 'load').mockReturnValue({});
    writeFileSync(blocker, '');
    await expect(config.save('phoneNumberId', '123')).rejects.toThrow();
    rmSync(blocker);
    failing.mockRestore();

    await config.save('phoneNumberId', '456');
    expect(store.load()).toEqual({ phoneNumberId: '456' });
  });

  it('keeps both credentials when two are saved at the same time', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'crm-settings-')), 'whatsapp-settings.json');
    const config = new WhatsAppConfig(new FileWhatsAppSettingsStore(path), {});
    await Promise.all([
      config.save('phoneNumberId', '123'),
      config.save('accessToken', 'saved-token-abcd'),
    ]);
    expect(new FileWhatsAppSettingsStore(path).load()).toEqual({
      phoneNumberId: '123',
      accessToken: 'saved-token-abcd',
    });
  });
});
