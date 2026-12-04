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

Concrete connectors, webhooks, queues and reliable sync arrive in **Phase 07**.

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

## Conventions

- Depend on **stable core API contracts**, not the core database schema.
- Each connector implements the `Connector` interface and registers with the registry.
- Follows the platform
  [API standards](https://github.com/Restopos-Erp-with-HR/restopos-erp-infrastructure/blob/main/docs/standards/API_STANDARDS.md).
