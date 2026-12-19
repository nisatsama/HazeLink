# HazeLink — Engineering Decisions

## Status: Initial foundation (Milestone 0)

## 1. Monorepo structure

The project is a single git repository with three logical areas:

- `frontend/` — React + Vite + TypeScript + Tailwind CSS
- `backend/` — Node.js + TypeScript Lambda handlers + domain services + Vitest tests
- `infrastructure/` — AWS SAM `template.yaml`

Shared route/stop catalogue lives in `backend/src/domain/catalog.ts` and is imported by both backend services and frontend service layer to keep route data consistent.

## 2. Why separate tables in DynamoDB

Three tables are used:

- **Observations** — append-only log of community reports (partition key `stopId`, sort key `receivedAt`)
- **StopStatuses** — current calculated status per stop (partition key `stopId`)
- **Idempotency** — persistent dedup records keyed by `reportId`

A single-table design was considered but rejected for this MVP because the access patterns are distinct and the tables have different lifecycles (observations append-only, statuses upserted frequently, idempotency append-only with TTL). Separate tables make the repository layer simpler and easier to test in isolation.

## 3. SQS FIFO design

- Message group ID = `stopId` (preserves per-stop ordering)
- Message deduplication ID = `reportId` (SQS-level dedup within the deduplication window)
- Batch size = 1 (simplifies per-stop ordering for the MVP)
- DLQ with redrive policy for failed messages

SQS FIFO deduplication is explicitly NOT a replacement for persistent database idempotency. The processing Lambda performs a conditional write keyed on `reportId` so that redelivery outside the SQS dedup window cannot create duplicate observations.

## 4. Status engine independence

The uncertainty-aware status engine (`backend/src/domain/statusEngine.ts`) is pure TypeScript with no AWS SDK dependency. It accepts a list of observations and configuration, and returns a status, evidence strength, and explanation. It is unit-testable without mocks.

## 5. Reporter identity

Browser generates a pseudonymous `reporterId` (random UUID stored in `localStorage`). This is documented as NOT providing strong identity verification or Sybil resistance.

## 6. Timestamps

The backend assigns the authoritative `receivedAt` timestamp at ingestion time. The client clock is never trusted for freshness calculations.

## 7. AWS credentials

SAM CLI and AWS CLI are not installed in this environment, and no AWS credentials are configured. Deployment is documented but not performed. No secrets are committed.

## 8. Lambda runtime

Node.js 20.x (supported by AWS Lambda). To be validated against installed SAM CLI when available.

## 9. Stale data

EventBridge Scheduler invokes a stale-data Lambda on a cadence. DynamoDB TTL is NOT used for immediate expiration (TTL deletion is eventual). Statuses are recalculated and moved to UNKNOWN when observations age out of the freshness window.

## 10. CORS

Configurable via `CORS_ORIGIN` environment variable. Defaults to `http://localhost:5173` for local development. Production origin should be set to the Amplify Hosting domain. Unrestricted `*` CORS is not used without documentation.
