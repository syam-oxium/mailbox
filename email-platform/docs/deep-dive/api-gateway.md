# api-gateway — Deep Dive

> The public API edge: a Fastify shell providing exactly the cross-cutting concerns — bearer-session authentication, per-client token-bucket rate limiting, correlation IDs, and uniform `{ code, message }` error shapes — onto which callers register business routes. Implements **CAP-INT** (Doc-1 §4.8, edge/API); acceptance criteria **SYS-INT-003/004, SYS-MTA-005**; the rate limiter carries the SYS-INT-002 abuse-control reference. Smallest service of the four (3 src files).

All paths relative to `services/api-gateway/`.

---

## 1. Source map

**`src/domain/rate-limit.ts` (30 lines)** — token-bucket rate limiter; "pure and deterministic given a clock, so it is unit-testable and adapter-swappable (Redis in production)" (1–4).
- `BucketState` (5–8): `{ tokens: number; lastRefillMs: number }` — state is a plain value, externalized from the class.
- `TokenBucket` (10–29): constructed with `capacity` and `refillPerSecond` (11–14).
  - `initial(nowMs)` (16–18): a full bucket.
  - `consume(state, nowMs, cost = 1)` (21–28): continuous refill — `refilled = min(capacity, tokens + elapsedSec * refillPerSecond)` with `elapsedSec` clamped ≥ 0 so a backwards clock cannot mint tokens (22–23); allowed iff `refilled >= cost`, returning the new state either way (24–27). No timers, no side effects: the bucket never "ticks", it just recomputes on use.

**`src/adapters/inbound/http.ts` (56 lines)** — the Fastify edge (the service's only adapter; inbound, not outbound).
- Fastify module augmentation (5–9): `FastifyRequest.session?: SessionClaims`.
- `GatewayOptions` (11–17): `sessions: SessionStore` (from `@email-platform/authn`), optional `rateCapacity`, `rateRefillPerSecond`, `now` clock override.
- `buildGateway(opts)` (23–55): "cross-cutting concerns only … Business routes are registered by callers" (19–22).
  - `Fastify({ logger: false, genReqId: () => crypto.randomUUID() })` (24) — every request gets a UUID id.
  - One shared `TokenBucket` with defaults **capacity 100, refill 50/s** (25), a per-process `Map<string, BucketState>` keyed by client (26), and the injectable `now` (27).
  - **`onRequest` hook** (29–45), in order: (1) echo `x-correlation-id: <req.id>` on **every** response, including 429s and errors (30); (2) rate-limit — client key = `x-client-id` header if present else `req.ip` (32), get-or-init bucket state, consume, store the new state (33–35), and on refusal reply `429 { code: 'RATE_LIMITED', message: 'Too many requests' }` (36–38); (3) authn — if an `Authorization: Bearer …` header is present, `sessions.verify(token)` and attach the claims to `req.session` on success (40–44). Note: an *invalid* token does not 401 here — the request proceeds anonymous; route handlers decide.
  - **`GET /health`** (47): open, `{ status: 'ok' }` — reachable without auth (but still rate-limited, since the hook runs first).
  - **`GET /whoami`** (49–52): session-gated — `401 { code: 'AUTH_REQUIRED', message: 'Sign in' }` without a session, else `{ userId, roles }` from the claims.

**`src/index.ts` (2 lines)** — barrel: `export * from './domain/rate-limit'` and `'./adapters/inbound/http'`.

**`tests/unit/gateway.test.ts` (59 lines)** — see §7.

Support: `package.json`, `tsconfig.json`, `vitest.config.ts`, `README.md` (capability table; the README's uniform hexagonal description overstates this service — see §4/§8).

---

## 2. Domain model

The entire domain is the rate-limit value pair:

### BucketState (`src/domain/rate-limit.ts:5–8`)

| Field | Type | Meaning |
| --- | --- | --- |
| `tokens` | `number` | fractional tokens remaining (continuous refill ⇒ non-integers are normal) |
| `lastRefillMs` | `number` | epoch ms of the last consume/refill computation |

### TokenBucket parameters (10–14)

| Parameter | Meaning | Gateway default |
| --- | --- | --- |
| `capacity` | burst ceiling; also the initial fill | 100 (http.ts:25) |
| `refillPerSecond` | sustained rate | 50 (http.ts:25) |

Invariants: tokens never exceed `capacity` (min-clamp, line 23); elapsed time is clamped ≥ 0 so clock regression cannot create tokens (22); `consume` is pure — same `(state, now, cost)` in, same result out — which is precisely what makes the state externally storable (the Redis-swap design note at 1–4).

Session claims (`userId`, `roles`, `email`, `phishingResistant`) are **not** this service's model — they belong to `@email-platform/authn`'s `SessionStore`; the gateway only transports them onto `req.session`.

There is no multi-org awareness at the edge: tenancy is resolved downstream (identity-directory's `organizationForDomain`) once business routes exist.

---

## 3. Application logic

### Token-bucket algorithm (rate-limit.ts:21–28)

Classic continuous-refill bucket: on each request, tokens accrued since `lastRefillMs` are added (capped at capacity), then one token (`cost = 1` from the gateway) is spent if available. With the defaults this allows a 100-request burst and a sustained 50 req/s per client key. Refusal still advances `lastRefillMs` and keeps the (partially refilled) token count — a throttled client earns capacity back at the refill rate while hammering, rather than being reset.

### Fastify hook pipeline (http.ts:29–45)

A single `onRequest` hook carries all three concerns in a deliberate order:

1. **Correlation first** (30) — the `x-correlation-id` header is set before any early return, so even a 429 is traceable to a request id.
2. **Rate limit before auth** (32–38) — token verification costs work; abusive clients are refused before the gateway spends it. The client key preference (`x-client-id` over IP) gives well-behaved clients (the mobile app sends a stable id — see §6) their own bucket instead of sharing a NAT'd IP bucket; the flip side is noted in §8.
3. **Auth is attach-only** (40–44) — `Bearer` tokens are verified via `SessionStore.verify` and valid claims land on `req.session`; missing/invalid tokens leave the request anonymous. Enforcement is per-route (`/whoami` at 49–52), so public routes like `/health` need no exemption machinery.

### Error envelope

Both refusals use the uniform shape the mobile client parses: `{ code: 'RATE_LIMITED' | 'AUTH_REQUIRED', message }` (37, 50) — matching `ApiException`'s expectations (`apps/mobile/lib/data/api/api_exception.dart:3`).

---

## 4. Ports & adapters

**No `src/ports/` directory and no outbound adapters exist** — like migration, this service diverges from the README's uniform hexagonal claim. It is a pure **inbound adapter package**: `adapters/inbound/http.ts` adapts HTTP onto the pure `TokenBucket` domain plus the externally-supplied `SessionStore`. The seams that exist are constructor-style, via `GatewayOptions` (http.ts:11–17):

- `sessions` — the authn dependency (no port interface of its own here; the concrete `SessionStore` type is used).
- `now` — injectable clock (deterministic tests, gateway.test.ts:40).
- `rateCapacity` / `rateRefillPerSecond` — policy knobs.

The intended production evolution is stated in the domain header: swap the per-process `Map<string, BucketState>` for a shared store (Redis) — the pure `consume(state, now)` contract is already shaped for a get/compute/set round-trip against external storage. No SSRF/filesystem concerns: the gateway makes no outbound requests and touches no disk.

---

## 5. Persistence ("DB") schema

**In-memory only — nothing persists.** The only state is the per-process `buckets: Map<string, BucketState>` inside the `buildGateway` closure (http.ts:26):

- Restart ⇒ every client gets a fresh full bucket.
- Multiple gateway instances ⇒ **independent** buckets per instance: a client's effective limit multiplies by the instance count behind a load balancer (see §8).
- The map grows monotonically — one entry per distinct client key (`x-client-id` value or IP), with no eviction/TTL.

Sessions are likewise in-memory, but inside `@email-platform/authn`'s `SessionStore`, not here. There are no files, no schema. (Contrast: identity-directory's `JsonKeyedStore` is the repo's durable pattern; a Redis bucket store is the stated path for this service, rate-limit.ts:4.)

---

## 6. UI flow

The gateway has no web UI of its own; its consumer is the **mobile app** (`apps/mobile`, Flutter):

- **`ApiClient`** (`apps/mobile/lib/data/api/api_client.dart:6–38`) is a Dio wrapper "that speaks the gateway's conventions": base URL + 15 s connect / 20 s receive timeouts (21–23), a stable **`x-client-id` header for per-client rate limiting** (24 — feeding http.ts:32), and an interceptor attaching `Authorization: Bearer <token>` from secure storage on every request (27–37). Errors are normalized through the gateway's `{ code, message }` envelope into `ApiException` (72–89), falling back to `HTTP_<status>` when the body is not the envelope (78–83) — so `RATE_LIMITED` and `AUTH_REQUIRED` surface to UI code as typed codes.
- **`HttpAuthRepository`** (`apps/mobile/lib/data/repositories/http_auth_repository.dart:6–53`): `currentAccount()` calls **`GET /whoami`** (45) — the one session-gated route that exists — and treats any failure as signed-out, clearing the stored token (47–51). `login()` POSTs `/auth/login` and `HttpMailRepository` expects mail endpoints — both documented in-source as "to be implemented on the gateway" (http_auth_repository.dart:8–10, http_mail_repository.dart:11): the contract is declared client-side ahead of the server routes.
- **`/health`** is the deploy/monitoring probe (open, still rate-limited).

The admin console and webmail do **not** go through the gateway — they are Next.js apps composing the services in-process (`apps/admin-console/lib/platform.ts`, `apps/webmail/lib/platform.ts`). The gateway is specifically the *external/programmatic* edge.

---

## 7. Tests & enforced invariants

Run: `pnpm --filter @email-platform/api-gateway test:unit`. One file, `tests/unit/gateway.test.ts` (Fastify `inject`, no sockets):

| Suite | Invariants enforced |
| --- | --- |
| http edge (6–48) | `/health` serves 200 `{status:'ok'}` without auth (12–14); `/whoami` is 401 anonymous (16–17) and 200 `{userId}` with a real `SessionStore`-issued bearer token (19–31); **429 beyond capacity** — capacity 2, refill 0, frozen clock: two 200s then a 429 for the same `x-client-id` (34–47) |
| token bucket (50–58) | a capacity-10 bucket refuses the 11th consume at t=0 and **allows again after 1 s at 5/s refill** (52–57) |

Untested (noted): per-key isolation (two different `x-client-id`s don't share a bucket); IP fallback keying; `x-correlation-id` presence; invalid-bearer behaviour (proceeds anonymous); fractional-token accumulation.

---

## 8. Risks / gaps

1. **Per-process rate limiting** (http.ts:26): the bucket map is closure state, so limits are per instance — N replicas ⇒ N× the intended budget per client, and a restart resets everyone. The domain is deliberately Redis-swappable (rate-limit.ts:1–4), but no shared-store adapter exists yet.
2. **Client-chosen rate-limit key**: `x-client-id` is attacker-controlled (32) — rotating the header value yields a fresh full bucket per value, sidestepping the limit entirely and (combined with no eviction) growing the map unboundedly. IP fallback only applies when the header is absent. A real edge needs the key bound to something the client cannot mint freely (the session, an API key) plus map eviction.
3. **No route surface yet**: `/health` and `/whoami` are the only routes (47–52). The mobile app already codes against `/auth/login` and mail endpoints that do not exist server-side — a contract gap tracked only in Dart comments.
4. **Hexagonal divergence**: no `ports/`, no outbound adapters; the README's uniform architecture claim overstates the structure (same divergence as migration). Harmless, but worth aligning docs or structure.
5. **Silent auth degradation**: an invalid/expired bearer token is indistinguishable from no token (40–44) — the client only learns at the first gated route. Acceptable for the current two routes; a busier surface may want an explicit 401 on *presented-but-invalid* credentials for faster client recovery (the mobile app currently relies on `/whoami` failing to trigger token cleanup).
6. **`logger: false`** (24): no request logging at the edge; correlation ids are emitted but nothing records them server-side. Fine for tests, a gap for production observability.
7. **In-memory sessions upstream**: `SessionStore` (authn) is process-local too, so gateway instances cannot share sessions — the same horizontal-scaling constraint as the buckets, one package over.
