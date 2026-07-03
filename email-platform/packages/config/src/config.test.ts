import { describe, it, expect } from 'vitest';
import { loadConfig, loadConfigFromEnv, ConfigError } from './index';

describe('config', () => {
  it('applies safe defaults (relay mode, 30-day quarantine)', () => {
    const cfg = loadConfig({ org: { name: 'Acme', primaryDomain: 'acme.com' } });
    expect(cfg.sending.mode).toBe('relay');
    expect(cfg.retention.quarantineDays).toBe(30);
  });

  it('fails fast on invalid config', () => {
    expect(() => loadConfig({ org: { name: '' } })).toThrow(ConfigError);
  });

  it('reads from env with coercion', () => {
    const cfg = loadConfigFromEnv({
      ORG_NAME: 'Corp',
      ORG_DOMAIN: 'corp.com',
      SENDING_MODE: 'direct',
      PER_MAILBOX_DAILY_CAP: '500',
    } as NodeJS.ProcessEnv);
    expect(cfg.sending.mode).toBe('direct');
    expect(cfg.sending.perMailboxDailyCap).toBe(500);
  });
});
