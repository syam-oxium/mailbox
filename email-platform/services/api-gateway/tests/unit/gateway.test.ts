import { describe, it, expect } from 'vitest';
import { SessionStore } from '@email-platform/authn';
import { buildGateway } from '../../src/adapters/inbound/http';
import { TokenBucket } from '../../src/domain/rate-limit';

describe('api-gateway / http edge', () => {
  it('serves health without auth and gates /whoami behind a session', async () => {
    const sessions = new SessionStore();
    const app = buildGateway({ sessions });

    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({ status: 'ok' });

    const anon = await app.inject({ method: 'GET', url: '/whoami' });
    expect(anon.statusCode).toBe(401);

    const session = sessions.issue({
      userId: 'u1',
      email: 'u1@example.com',
      roles: ['user'],
      phishingResistant: true,
    });
    const authed = await app.inject({
      method: 'GET',
      url: '/whoami',
      headers: { authorization: `Bearer ${session.token}` },
    });
    expect(authed.statusCode).toBe(200);
    expect(authed.json()).toMatchObject({ userId: 'u1' });
    await app.close();
  });

  it('rate-limits clients beyond capacity', async () => {
    const sessions = new SessionStore();
    const app = buildGateway({
      sessions,
      rateCapacity: 2,
      rateRefillPerSecond: 0,
      now: () => 1000,
    });
    const headers = { 'x-client-id': 'tester' };
    expect((await app.inject({ method: 'GET', url: '/health', headers })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/health', headers })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/health', headers })).statusCode).toBe(429);
    await app.close();
  });
});

describe('api-gateway / token bucket', () => {
  it('refills over time', () => {
    const bucket = new TokenBucket(10, 5);
    let state = bucket.initial(0);
    for (let i = 0; i < 10; i++) state = bucket.consume(state, 0).state;
    expect(bucket.consume(state, 0).allowed).toBe(false);
    expect(bucket.consume(state, 1000).allowed).toBe(true); // +5 tokens after 1s
  });
});
