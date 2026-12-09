# restopos-erp-integrations

Adapters and connectors for external systems, for the Restopos ERP + HRMS platform.
Built with NestJS + TypeScript. It talks to the `restopos-erp-core` REST API and external
systems; it **does not own domain business rules and never writes to the core database
directly**.

## Phase 01 scope

A runnable foundation only — no concrete connectors yet:

- NestJS 10 + TypeScript (strict), `/api/v1` prefix, validation pipe.
- Shared error-envelope filter and correlation-id middleware (consistent with core).
- **Connector contract** (`src/connectors/connector.interface.ts`) and an (empty)
  **connector registry** with discovery + health endpoints.
- **Health** endpoints (liveness + readiness that checks Redis and core API reachability).
- OpenAPI at `/api/docs` (non-production). Unit test, Dockerfile, CI.

The Phase 07 payment adapter foundation now includes Tap and Moyasar APIs, signature-verified webhooks and a Redis event stream. A durable Redis-backed email queue is also available; actual email delivery requires a configured HTTP email provider and shared internal token.

## Prerequisites

- Node.js 20 (`nvm use`)
- Redis running (via `restopos-erp-infrastructure`); `restopos-erp-core` running for a
  green readiness check.

## Setup

```bash
cp .env.example .env     # placeholders only — never commit .env
npm ci
npm run start:dev
```

Service starts on `http://localhost:3003` with prefix `/api/v1`.

- Liveness:  `GET /api/v1/health`
- Readiness: `GET /api/v1/health/ready`
- Connectors: `GET /api/v1/connectors` (empty in Phase 01)
- OpenAPI UI: `/api/docs`

## Scripts

| Script | Purpose |
|---|---|
| `npm run start:dev` | Watch-mode dev server |
| `npm run build` | Production build |
| `npm run lint` / `format:check` / `typecheck` / `test` | Quality gates |

## Internal email queue

The service exposes `POST /api/v1/internal/notifications/email` and `GET /api/v1/internal/notifications/email/:id`. Both require the `x-internal-token` header and a configured `INTERNAL_API_TOKEN`. Jobs are queued in Redis with encrypted payloads, atomically claimed into a processing lease, recovered if a worker crashes, retried with exponential backoff, and moved to a dead-letter sorted set after five failed attempts. Delivery is at-least-once: the provider should honor the supplied notification ID/idempotency key to suppress duplicates if a worker crashes after provider acceptance but before acknowledgement. Delivery is delegated to `EMAIL_DELIVERY_ENDPOINT` using `EMAIL_DELIVERY_TOKEN`; the endpoint must accept JSON `{ to, subject, text, html, metadata }`. No email is sent until those values are configured. `EMAIL_QUEUE_ENCRYPTION_KEY` must be a base64-encoded 32-byte key (generate with `openssl rand -base64 32`); email bodies and recipients are encrypted with AES-256-GCM before being written to Redis. Monitor Redis keys `restopos:notifications:email:queue`, `restopos:notifications:email:processing`, `restopos:notifications:email:dead`, and `restopos:notifications:email:status:<id>`. Internal monitoring can read aggregate queue depths from `GET /api/v1/internal/notifications/email/stats` using the shared internal token; alert on a sustained dead-letter count above zero or a growing queue depth. Status reads also require the tenant ID and never return the email body or recipient.


## Payment provider adapters (Phase 07 — in progress)

- **Tap Payments**: creates hosted-checkout charges using `src_all`, requires an
  idempotency key, retrieves charge status, and verifies Tap's HMAC-SHA256
  `hashstring` webhook signature.
- **Moyasar**: creates server-authorized Payment Intents and retrieves payment status.
  The browser/mobile client must complete the intent with the Moyasar publishable key;
  cardholder data must never be sent to this backend.
- Both webhook endpoints verify provider authenticity before accepting events.
  Normalized events are deduplicated for 30 days and appended to the Redis Stream
  `restopos:integration:payment-events`.
- Connector discovery reports whether provider credentials are configured; it is not a
  live provider availability probe.

All routes are under `/api/v1`:

| Method | Route | Authentication |
|---|---|---|
| POST | `/payments/tap/charges` | `x-internal-token` + `idempotency-key` |
| GET | `/payments/tap/charges/:id` | `x-internal-token` |
| POST | `/payments/moyasar/intents` | `x-internal-token` |
| GET | `/payments/moyasar/payments/:id` | `x-internal-token` |
| POST | `/webhooks/tap` | Tap `hashstring` signature |
| POST | `/webhooks/moyasar` | Moyasar shared webhook secret |

### Payment release gate

Verified webhook events are currently stored in Redis, but a consumer that relays them
to the core API and records/settles ERP receipts is still required before a provider
payment can automatically mark an invoice as paid. Do not enable live payments until
that consumer, core-side idempotency, sandbox acceptance, refund/reconciliation flows,
and operational monitoring are complete. Keep `TAP_SECRET_KEY`,
`MOYASAR_SECRET_KEY`, and `MOYASAR_WEBHOOK_SECRET` server-side only.

## Conventions

- Depend on **stable core API contracts**, not the core database schema.
- Each connector implements the `Connector` interface and registers with the registry.
- Follows the platform
  [API standards](https://github.com/Restopos-Erp-with-HR/restopos-erp-infrastructure/blob/main/docs/standards/API_STANDARDS.md).
