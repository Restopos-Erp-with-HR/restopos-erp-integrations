# restopos-erp-integrations

Adapters and connectors for external systems, for the Restopos ERP + HRMS platform.
Built with NestJS + TypeScript. It talks to the `restopos-erp-core` REST API and external
systems; it **does not own domain business rules and never writes to the core database
directly**.

## Current implementation

### Payment provider adapters (Phase 07 — in progress)

- **Tap Payments**: creates hosted-checkout charges using `src_all`, requires an
  idempotency key, retrieves charge status, and verifies Tap's HMAC-SHA256
  `hashstring` webhook signature.
- **Moyasar**: creates server-authorized Payment Intents and retrieves payment status.
  The browser/mobile client must complete the intent with the Moyasar publishable key;
  cardholder data must never be sent to this backend.
- Both provider webhook endpoints verify the provider secret/signature before accepting
  events. Verified payment events are normalized, deduplicated for 30 days, and appended
  to the Redis Stream `restopos:integration:payment-events`.
- The connector discovery endpoint reports whether Tap and Moyasar credentials are
  configured. This is configuration health, not a live provider availability probe.

### Payment API

All routes are under `/api/v1`.

| Method | Route | Authentication |
|---|---|---|
| POST | `/payments/tap/charges` | `x-integration-api-key` + `idempotency-key` |
| GET | `/payments/tap/charges/:id` | `x-integration-api-key` |
| POST | `/payments/moyasar/intents` | `x-integration-api-key` |
| GET | `/payments/moyasar/payments/:id` | `x-integration-api-key` |
| POST | `/webhooks/tap` | Tap `hashstring` signature |
| POST | `/webhooks/moyasar` | Moyasar shared webhook secret |

Internal payment creation/retrieval endpoints require a server-to-server key. Do not
expose `INTEGRATIONS_API_KEY` in browser or mobile application bundles.

### Important release gate

The webhook receiver currently verifies and durably queues normalized events. A
consumer that relays those events into the core API and records/settles ERP receipts is
still required before a provider payment can automatically mark an invoice as paid.
Do not enable live payments until that consumer, core-side idempotency, sandbox
acceptance, refund/reconciliation flows, and operational monitoring are complete.

## Foundation

- NestJS 10 + TypeScript (strict), `/api/v1` prefix, validation pipe.
- Shared error-envelope filter and correlation-id middleware.
- Connector contract and registry with discovery + health endpoints.
- Health endpoints (liveness + readiness checks Redis and core API reachability).
- OpenAPI at `/api/docs` (non-production), unit tests, Dockerfile and CI.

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

- Liveness: `GET /api/v1/health`
- Readiness: `GET /api/v1/health/ready`
- Connectors: `GET /api/v1/connectors`
- Connector health: `GET /api/v1/connectors/health`
- OpenAPI UI: `/api/docs`

## Environment

Configure server-side sandbox credentials first:

- `INTEGRATIONS_API_KEY`
- `TAP_SECRET_KEY`
- `MOYASAR_SECRET_KEY`
- `MOYASAR_WEBHOOK_SECRET`

Never commit real credentials. Use live keys only after the release gates above pass.

## Scripts

| Script | Purpose |
|---|---|
| `npm run start:dev` | Watch-mode dev server |
| `npm run build` | Production build |
| `npm run lint` / `format:check` / `typecheck` / `test` | Quality gates |

## Conventions

- Depend on **stable core API contracts**, not the core database schema.
- Each connector implements the `Connector` interface and registers with the registry.
- Follows the platform
  [API standards](https://github.com/Restopos-Erp-with-HR/restopos-erp-infrastructure/blob/main/docs/standards/API_STANDARDS.md).
