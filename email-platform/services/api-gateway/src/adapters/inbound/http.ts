import Fastify, { type FastifyInstance } from 'fastify';
import { SessionStore, type SessionClaims } from '@email-platform/authn';
import { TokenBucket, type BucketState } from '../../domain/rate-limit';

declare module 'fastify' {
  interface FastifyRequest {
    session?: SessionClaims;
  }
}

export interface GatewayOptions {
  sessions: SessionStore;
  /** requests per client per window */
  rateCapacity?: number;
  rateRefillPerSecond?: number;
  now?: () => number;
}

/**
 * The public API edge (Doc-1 CAP-INT). Cross-cutting concerns only: authN (session), rate-limiting,
 * correlation IDs, and uniform error shapes. Business routes are registered by callers.
 */
export function buildGateway(opts: GatewayOptions): FastifyInstance {
  const app = Fastify({ logger: false, genReqId: () => crypto.randomUUID() });
  const bucket = new TokenBucket(opts.rateCapacity ?? 100, opts.rateRefillPerSecond ?? 50);
  const buckets = new Map<string, BucketState>();
  const now = opts.now ?? (() => Date.now());

  app.addHook('onRequest', async (req, reply) => {
    reply.header('x-correlation-id', req.id);

    const clientKey = req.headers['x-client-id']?.toString() ?? req.ip;
    const state = buckets.get(clientKey) ?? bucket.initial(now());
    const { state: nextState, allowed } = bucket.consume(state, now());
    buckets.set(clientKey, nextState);
    if (!allowed) {
      return reply.code(429).send({ code: 'RATE_LIMITED', message: 'Too many requests' });
    }

    const auth = req.headers.authorization;
    if (auth?.startsWith('Bearer ')) {
      const claims = opts.sessions.verify(auth.slice(7));
      if (claims) req.session = claims;
    }
  });

  app.get('/health', async () => ({ status: 'ok' }));

  app.get('/whoami', async (req, reply) => {
    if (!req.session) return reply.code(401).send({ code: 'AUTH_REQUIRED', message: 'Sign in' });
    return { userId: req.session.userId, roles: req.session.roles };
  });

  return app;
}
