# HazeLink — Community-Powered Transport Reliability for Winter Fog

> **Don't wait blindly. Know what commuters have actually observed.**

[![Repository](https://img.shields.io/badge/GitHub-nisatsama%2FHazeLink-1e293b?logo=github)](https://github.com/nisatsama/HazeLink)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-087ea4?logo=react&logoColor=white)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B%20%2F%20Lambda%2024.x-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![AWS SAM](https://img.shields.io/badge/AWS%20SAM-Serverless%20IaC-ff9900?logo=amazonaws&logoColor=white)](https://aws.amazon.com/serverless/sam/)
[![Vitest](https://img.shields.io/badge/Vitest-49%20Passing%20Tests-6e9f18?logo=vitest&logoColor=white)](https://vitest.dev/)

---

## Project Overview

HazeLink is a community-powered transport reliability platform built for commuters navigating winter fog, low visibility, and unpredictable shared or informal transit services (such as shared autos, e-rickshaws, and local fixed-route vehicles).

Traditional transit tools rely on static timetables, operator-published alerts, or vehicle GPS feeds—data sources that are frequently absent or out of date for local and informal routes. HazeLink takes a different approach: it aggregates recent, independent commuter observations at the stop level and evaluates them through a deterministic, uncertainty-aware status engine.

Its central design principle is simple:
https://hazelink-816029639599.asia-southeast1.run.app/
> **Uncertainty should be communicated, not hidden.**

When evidence is missing, stale, uncorroborated, or contradictory, HazeLink surfaces `UNKNOWN` or `CONFLICTING_REPORTS` rather than inventing an arrival prediction or assuming service has stopped.

---

## Project Status & Implementation Transparency

| Layer | Current Status | Notes |
|---|---|---|
| **Frontend Local Demo** | **Working locally** | React + Vite dashboard runs out of the box using an in-memory adapter (`frontend/src/localApi.ts`) backed by the same status-engine logic. |
| **Backend Domain & Handlers** | **Implemented & unit-tested** | Deterministic status engine, Zod validation, DynamoDB repository, SQS FIFO producer, API Gateway handlers, and EventBridge stale-data handler (`47/47` tests passing). |
| **Frontend AWS Adapter** | **Implemented** | `frontend/src/api.ts` switches to AWS API Gateway endpoints when `VITE_API_BASE_URL` is configured, including honest `202 Accepted` (`PENDING`) handling. |
| **AWS SAM Infrastructure** | **Configured & validated in CloudShell** | `infrastructure/template.yaml` defines API Gateway, 4 Lambda functions (`nodejs24.x`), SQS FIFO + DLQ, 3 DynamoDB tables, EventBridge schedule, and CloudWatch log groups. |
| **Live AWS Cloud Deployment** | **Not deployed (Pending)** | Deployment was blocked by an AWS Organizations Service Control Policy (SCP) denying `cloudformation:CreateChangeSet`. No live AWS endpoints are active. |

---

## Table of Contents

- [Problem Statement](#problem-statement)
- [Why Existing Approaches Leave an Information Gap](#why-existing-approaches-leave-an-information-gap)
- [Existing Market Analysis & Competitive Comparison](#existing-market-analysis--competitive-comparison)
- [Why HazeLink Is Different](#why-hazelinks-unique-solution)
- [Key Features](#key-features)
- [How It Works](#how-it-works)
- [The Intelligence Behind HazeLink: Freshness-Aware, Uncertainty-Conscious Status Evaluation](#the-intelligence-behind-hazelink-freshness-aware-uncertainty-conscious-status-evaluation)
- [System Architecture](#system-architecture)
- [End-to-End Workflow](#end-to-end-workflow)
- [Technology Stack](#technology-stack)
- [API Documentation](#api-documentation)
- [Repository Structure](#repository-structure)
- [Installation & Local Development](#installation--local-development)
- [Configuration & Environment Variables](#configuration--environment-variables)
- [Testing & Validation](#testing--validation)
- [AWS Integration & Deployment Status](#aws-integration--deployment-status)
- [Security, Privacy, and Reliability](#security-privacy-and-reliability)
- [Engineering Feasibility and Design Decisions](#engineering-feasibility-and-design-decisions)
- [Current Limitations and Known Challenges](#current-limitations-and-known-challenges)
- [Future Roadmap](#future-roadmap)
- [Contributing](#contributing)
- [License](#license)
- [Acknowledgements](#acknowledgements)

---

## Problem Statement

Consider a common winter morning commute:

1. A commuter arrives at a local stop during dense winter fog with severely reduced visibility.
2. Shared vehicles may be delayed by fog, passing already full, temporarily paused, or operating normally.
3. Official schedules do not reflect weather-induced disruptions, and informal or shared vehicles rarely broadcast live GPS telemetry.
4. Standing at the stop, the commuter cannot tell whether to keep waiting, walk to another junction, or arrange alternative transport.
5. **A false-confidence prediction is worse than no prediction:** telling a commuter a route is "active" based on one stale or unverified signal leads to wasted time in unsafe cold or visibility conditions.

This information gap disproportionately affects:

- **Students** travelling to early-morning classes.
- **Daily wage earners and shift workers** with strict arrival windows.
- **Commuters using shared or informal transport** (shared autos, e-rickshaws, local vans) that operate without centralized dispatch APIs.
- **Communities without GTFS-Realtime or GPS fleet feeds**, where digital transit maps show either static timetables or no service information at all.

---

## Why Existing Approaches Leave an Information Gap

Most existing mobility tools are optimized for **formal transit agencies** or **private vehicle drivers**, not stop-level situational awareness for informal or fog-disrupted routes:

- **Static GTFS schedules** assume vehicles follow published timetables, which break down during severe fog.
- **GTFS-Realtime and operator portals** provide live trip updates, vehicle positions, and service alerts, but require transit agencies to instrument fleets with GPS hardware and maintain live feeds.
- **Crowdsourced road navigation apps (e.g., Waze, Google Maps traffic)** excel at road-segment speed, hazards, and closures reported by drivers, and Google Maps also collects transit crowdedness feedback—but neither is designed to evaluate stop-level vehicle availability for unscheduled shared transport using explicit corroboration and decay rules.
- **Informal messaging groups** (e.g., WhatsApp/Telegram) share useful ad-hoc updates, but messages are unstructured, buried in chat noise, lack freshness decay, and cannot distinguish one vocal user from independent corroboration.

---

## Existing Market Analysis & Competitive Comparison

| Dimension | Traditional Schedules (Static GTFS / Timetables) | GPS / Fleet Tracking (GTFS-Realtime / Operator Apps) | General Crowdsourcing (Waze / Maps Traffic & Crowdedness) | HazeLink |
|---|---|---|---|---|
| **Depends on official schedules** | Yes | Often paired with GTFS schedules | Not for road incidents; yes for transit | Not inherently |
| **Requires live vehicle GPS** | No | Usually | No (uses user/driver phones) | No |
| **Stop-level commuter observations** | No | Varies (focuses on vehicle telemetry) | Varies (strong on road segments/crowdedness) | Core concept |
| **Evidence freshness** | Static / periodic updates | Real-time telemetry | Varies by incident type | Explicitly evaluated (`exp(-age / τ)`) |
| **Independent reporter corroboration** | N/A | N/A | Varies | Explicitly enforced (`minReporters = 2`) |
| **Communicates uncertainty** | Rarely | Rarely | Varies | Core design principle |
| **Conservative `UNKNOWN` state** | No | Rare (often falls back to schedule) | Not the primary design focus | Yes |

---

## HazeLink's Unique Solution

### Why HazeLink Is Different

1. **Observation-driven intelligence:** Uses structured, commuter-submitted stop observations instead of assuming universal vehicle GPS.
2. **Freshness-aware evaluation:** Applies exponential time decay (`τ = 600s`) and a strict 10-minute freshness window so stale reports expire automatically.
3. **Reporter independence:** Deduplicates by `reporterId` per stop, keeping only the latest valid report per reporter—repeated clicks from one user cannot inflate corroboration.
4. **Evidence-based status:** Combines freshness (`F`), category agreement (`A`), and independent-reporter corroboration (`R`) into a transparent `0–100` heuristic score.
5. **Uncertainty-aware classification:** Insufficient corroboration (`< 2` independent reporters) or future-dated reports explicitly return `UNKNOWN`.
6. **Conflict awareness:** When independent reporters disagree below the agreement threshold (`0.67`), the engine surfaces `CONFLICTING_REPORTS` rather than hiding dissent.
7. **No invented ETAs:** HazeLink never fabricates arrival countdowns without an actual arrival-time data source.
8. **Event-oriented architecture:** Separates `POST /observations` ingestion (`202 Accepted`) from SQS FIFO ordered processing and DynamoDB persistence.
9. **Explainability:** Every status response includes a human-readable `explanation`, `contributorCount`, and `evidenceStrength`.

---

## Key Features

- **5-state commuter observation vocabulary** (`VEHICLE_SEEN`, `VEHICLE_FULL`, `FOG_DELAY`, `SERVICE_PAUSED`, `SERVICE_RESUMED`).
- **Deterministic, pure TypeScript status engine** shared conceptually across backend and local demo mode.
- **Stop-level conservative status cards** displaying status, evidence strength, independent contributor count, report count, and explanation.
- **Dual-mode frontend**: works immediately in local demonstration mode without AWS credentials, or connects to Amazon API Gateway via `VITE_API_BASE_URL`.
- **Serverless AWS architecture**: API Gateway, Lambda (`nodejs24.x`), SQS FIFO + DLQ, DynamoDB on-demand tables, EventBridge stale-data scheduler, and CloudWatch log groups.

---

## How It Works

### Commuter Journey

1. A commuter opens HazeLink and selects a route (e.g., *Railway Station to College Gate*) and a target stop.
2. They inspect the stop's current status (`UNKNOWN`, `ACTIVE`, `LIMITED_CAPACITY`, `FOG_DELAY`, `POSSIBLY_DISRUPTED`, or `CONFLICTING_REPORTS`) along with its evidence strength and contributor count.
3. To report what they see at the stop, they choose one of the five observation types and click **Submit Observation**:

| Event Type | Meaning | Mapped Status Category |
|---|---|---|
| `VEHICLE_SEEN` | A shared vehicle was observed arriving or passing | `ACTIVE` |
| `SERVICE_RESUMED` | Service appears to have resumed after a pause | `ACTIVE` |
| `VEHICLE_FULL` | Passing vehicles are full / boarding is constrained | `LIMITED_CAPACITY` |
| `FOG_DELAY` | Vehicles are experiencing fog-related delays | `FOG_DELAY` |
| `SERVICE_PAUSED` | Service appears temporarily paused or disrupted | `POSSIBLY_DISRUPTED` |

4. The backend assigns the authoritative `receivedAt` timestamp (never trusting the client clock), validates the payload with Zod, and enqueues the observation onto SQS FIFO.
5. The processor Lambda deduplicates, stores the observation, recalculates stop status via the status engine, and updates DynamoDB.
6. Other commuters polling or loading the stop see the updated status and supporting explanation.

> **Important distinction:** A submitted report is evidence of what a commuter observed—it is **not** independently verified proof of the state of the entire transport service.

---

## The Intelligence Behind HazeLink: Freshness-Aware, Uncertainty-Conscious Status Evaluation

Implemented in [`backend/src/domain/statusEngine.ts`](backend/src/domain/statusEngine.ts) and verified by 27 unit tests in [`backend/tests/domain/statusEngine.test.ts`](backend/tests/domain/statusEngine.test.ts).

### Default Configuration

| Parameter | Default Value | Purpose |
|---|---|---|
| `freshnessWindowSeconds` | `600` (10 minutes) | Observations older than this window receive weight `0` and are excluded. |
| `tauSeconds` | `600` | Exponential decay time constant $\tau$. |
| `minReporters` | `2` | Minimum independent reporters required before classifying an operational status. |
| `minAgreement` | `0.67` | Minimum weighted agreement required to avoid `CONFLICTING_REPORTS`. |

### 1. Observation Freshness

Each observation's freshness weight is computed as:

$$w_i = \exp\left(-\frac{\text{age}_i}{\tau}\right)$$

- Invalid timestamps or observations with $\text{age}_i > \text{freshnessWindowSeconds}$ receive $w_i = 0$ and are excluded.
- Future-dated observations ($\text{receivedAt} > \text{now}$) receive $w_i = 1$ in `calculateFreshnessWeight`, **but** `process()` explicitly prevents future-dated observations from establishing an operational status when non-future independent reporters are below `minReporters`.

### 2. Reporter Independence

`deduplicateByReporter` groups valid observations by `reporterId`, retaining **only the latest valid observation per reporter** within the freshness window. Submitting the same report five times from one browser session still counts as `uniqueReporterCount = 1`.

### 3. Evidence Agreement & Corroboration

- Observations are grouped by mapped status category, and the category with the highest report count is selected as `dominant`.
- Weighted agreement $A \in [0, 1]$ measures the share of total weighted category support held by `dominant`.
- Corroboration factor $R$ scales linearly up to 3 independent reporters:

$$R = \min\left(\frac{\text{uniqueReporterCount}}{3},\ 1\right)$$

### 4. Evidence Strength Score

$$C = \text{round}\bigl(100 \times F \times A \times R\bigr)$$

Where $F$ is the mean freshness weight of the deduplicated observations.

> **What $C$ is NOT:** $C$ is a deterministic **heuristic evidence-strength score** (`0–100`). It is **not** a probability, **not** a statistically calibrated confidence interval, and **not** an accuracy percentage.

### 5. Status Classification Rules

| Status | Condition | Meaning |
|---|---|---|
| `UNKNOWN` | `uniqueReporterCount === 0`, `< minReporters`, or insufficient non-future reporters | Evidence is insufficient to make a responsible classification. Absence of reports never implies service has stopped. |
| `CONFLICTING_REPORTS` | `uniqueReporterCount >= minReporters` and `agreement < minAgreement` | Independent reporters disagree on current conditions. |
| `ACTIVE` | Sufficient corroboration & agreement; dominant is `VEHICLE_SEEN` / `SERVICE_RESUMED` | Recent evidence indicates vehicles or resumed service were observed. |
| `LIMITED_CAPACITY` | Sufficient corroboration & agreement; dominant is `VEHICLE_FULL` | Recent reports indicate passing vehicles are full. |
| `FOG_DELAY` | Sufficient corroboration & agreement; dominant is `FOG_DELAY` | Multiple commuters report fog-related delays. |
| `POSSIBLY_DISRUPTED` | Sufficient corroboration & agreement; dominant is `SERVICE_PAUSED` | Multiple commuters report interrupted service. |

### Worked Illustrative Examples

- **One recent report** (`rep1`: `VEHICLE_SEEN` 5 min ago): `uniqueReporterCount = 1 < 2` → **`UNKNOWN`** (*"Insufficient corroboration — only 1 independent reporter"*).
- **Two independent agreeing reports** (`rep1`: `VEHICLE_SEEN` 5 min ago, `rep2`: `VEHICLE_SEEN` 3 min ago): $F \approx 0.67$, $A = 1.0$, $R = 0.67$, $C \approx 45$ → **`ACTIVE`**.
- **Two contradictory reports** (`rep1`: `VEHICLE_SEEN`, `rep2`: `VEHICLE_FULL`): $A < 0.67$ → **`CONFLICTING_REPORTS`**.
- **Stale reports** (`age > 600s`): Filtered out (`w = 0`) → **`UNKNOWN`**.

---

## System Architecture

```mermaid
flowchart LR
    Commuter["Commuter Browser"] -->|"Local Demo Mode (default)"| LocalApi["localApi.ts (In-Memory Store + Engine)"]
    Commuter -->|"VITE_API_BASE_URL set"| APIGW["Amazon API Gateway (HazeLinkApi)\n[Designed / Configured — Not Deployed]"]

    subgraph AWS ["AWS Serverless Backend (Configured in infrastructure/template.yaml — Not Deployed)"]
        APIGW -->|"POST /observations"| Ingest["Ingestion Lambda\n(dist/handlers/ingestion.handler)"]
        APIGW -->|"GET /health, /routes, /stops/*"| Query["Query Lambda\n(dist/handlers/query.handler)"]

        Ingest -->|"MessageGroupId: stopId\nMessageDeduplicationId: reportId"| SQS["SQS FIFO Queue\n(Observations.fifo)"]
        SQS -->|"maxReceiveCount: 5"| DLQ["SQS FIFO DLQ\n(Observations-dlq.fifo)"]
        SQS -->|"BatchSize: 1"| Proc["Processor Lambda\n(dist/handlers/processor.handler)"]

        Proc -->|"Idempotency check/put"| DDBIdem[("DynamoDB\nIdempotency Table")]
        Proc -->|"Store observation"| DDBObs[("DynamoDB\nObservations Table + GSI")]
        Proc -->|"Put calculated status"| DDBStat[("DynamoDB\nStopStatuses Table")]

        Query -->|"Read status & recent reports"| DDBStat
        Query -->|"Query recent observations"| DDBObs

        EB["EventBridge Schedule\n(rate: 1 minute)"] -->|"Periodic trigger"| Stale["Stale-Data Lambda\n(dist/handlers/staleData.handler)"]
        Stale -->|"Read observations"| DDBObs
        Stale -->|"Expire stale -> UNKNOWN"| DDBStat

        Ingest -.-> CW["CloudWatch Logs\n(14-day retention)"]
        Proc -.-> CW
        Query -.-> CW
        Stale -.-> CW
    end
```

---

## End-to-End Workflow

### Observation Submission & Retrieval Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor C1 as Commuter A
    participant UI as React Frontend (api.ts)
    participant GW as API Gateway
    participant Ing as Ingestion Lambda
    participant SQS as SQS FIFO (+ DLQ)
    participant Proc as Processor Lambda
    participant DDB as DynamoDB (Idempotency / Obs / Status)
    participant Qry as Query Lambda
    actor C2 as Commuter B

    C1->>UI: Select stop + eventType, click Submit Observation
    UI->>GW: POST /observations
    GW->>Ing: Invoke ingestion.handler
    Ing->>Ing: Validate JSON & Zod schema + DEMO_ROUTES
    Ing->>SQS: SendMessage (GroupId=stopId, DedupId=reportId)
    Ing-->>GW: 202 Accepted { status: "PENDING", reportId }
    GW-->>UI: 202 Accepted (UI displays queued/pending state)

    SQS->>Proc: Deliver message (BatchSize: 1)
    Proc->>DDB: GetItem Idempotency(reportId)
    alt Duplicate reportId
        Proc-->>SQS: Acknowledge without re-inserting
    else New observation
        Proc->>DDB: PutItem Observations & Idempotency
        Proc->>DDB: Query recent observations for stopId
        Proc->>Proc: statusEngine.process(observations)
        Proc->>DDB: PutItem StopStatuses
        Note over SQS,Proc: On unhandled error, SQS retries up to 5x then routes to DLQ
    end

    C2->>UI: Open dashboard / poll stop status
    UI->>GW: GET /stops/{stopId}/status
    GW->>Qry: Invoke query.handler
    Qry->>DDB: GetItem StopStatuses + Query Observations
    Qry-->>UI: 200 OK { status, evidenceStrength, contributorCount, explanation }
```

### Periodic Stale-Data Evaluation

```mermaid
flowchart TD
    Sched["EventBridge Schedule (rate: 1 minute)"] --> Lambda["StaleData Lambda"]
    Lambda --> Loop["For each stop in DEMO_ROUTES"]
    Loop --> ReadObs["Query recent observations from DynamoDB"]
    ReadObs --> Eval["Run statusEngine.process(observations, now)"]
    Eval --> Write["PutItem updated status to StopStatuses\n(decayed/expired stops return to UNKNOWN)"]
```

---

## Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend** | React 18 | Component-based commuter dashboard UI |
| **Frontend language** | TypeScript 5.3 | Static type safety |
| **Build tooling** | Vite 5 | Local dev server and production bundling |
| **Styling** | CSS + utility classes (`index.css`, inline styles) | Responsive layout and color-independent badges |
| **Icons** | Lucide React (`lucide-react`) | UI icon dependency |
| **Backend runtime** | Node.js (20+ local / `nodejs24.x` SAM target) | Serverless execution |
| **Backend language** | TypeScript 5.3 (`ES2020`, `commonjs`) | Typed domain, validator, repository, and handler code |
| **Validation** | Zod 3 | Runtime request payload validation |
| **AWS SDK** | `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`, `@aws-sdk/client-sqs` | DynamoDB and SQS FIFO integration |
| **Cloud API** | Amazon API Gateway | REST API with CORS and throttling |
| **Compute** | AWS Lambda | Thin ingestion, processor, query, and stale-data handlers |
| **Messaging** | Amazon SQS FIFO + DLQ | Ordered per-stop delivery and dead-letter handling |
| **Database** | Amazon DynamoDB (`PAY_PER_REQUEST`) | Observations, StopStatuses, and Idempotency tables |
| **Scheduling** | Amazon EventBridge | 1-minute stale-observation re-evaluation |
| **Observability** | Amazon CloudWatch | Structured JSON logs with 14-day retention |
| **Infrastructure** | AWS SAM (`infrastructure/template.yaml`) | Infrastructure as code |
| **Testing** | Vitest + Testing Library + jsdom | Automated backend and frontend tests |

---

## API Documentation

All endpoints are configured in [`infrastructure/template.yaml`](infrastructure/template.yaml) and implemented across [`backend/src/handlers/query.ts`](backend/src/handlers/query.ts) and [`backend/src/handlers/ingestion.ts`](backend/src/handlers/ingestion.ts).

| Method | Path | Handler | Status | Purpose |
|---|---|---|---|---|
| `GET` | `/health` | `query.handler` | Implemented & SAM-wired | Service health check |
| `GET` | `/routes` | `query.handler` | Implemented & SAM-wired | List available demo routes and stops |
| `GET` | `/routes/{routeId}/stops` | `query.handler` | Implemented & SAM-wired | List stops for a specific route |
| `GET` | `/stops/{stopId}/status` | `query.handler` | Implemented & SAM-wired | Retrieve calculated stop status & recent observations |
| `GET` | `/stops/{stopId}/reports` | `query.handler` | Implemented & SAM-wired | Retrieve recent observations for a stop |
| `POST` | `/observations` | `ingestion.handler` | Implemented & SAM-wired | Validate and enqueue an observation to SQS FIFO |

### `GET /health`

- **200 OK**:
```json
{
  "status": "ok",
  "timestamp": "2026-12-20T12:00:00.000Z",
  "service": "hazelink-backend"
}
```

### `GET /routes`

- **200 OK**: Returns `{ "routes": [...] }` from `DEMO_ROUTES`.

### `GET /routes/{routeId}/stops`

- **Path parameter**: `routeId` (e.g., `railway-to-college`).
- **200 OK**: `{ "routeId": "railway-to-college", "stops": [...] }`
- **404 Not Found**: `{ "error": "Route \"...\" not found" }`

### `GET /stops/{stopId}/status`

- **Path parameter**: `stopId` (e.g., `railway-station-stand`).
- **200 OK (no observations / no status record yet)**:
```json
{
  "stopId": "railway-station-stand",
  "status": "UNKNOWN",
  "evidenceStrength": 0,
  "contributorCount": 0,
  "latestObservationAt": "",
  "explanation": "No recent observations available",
  "recentObservations": []
}
```
- **200 OK (with persisted status)**:
```json
{
  "stopId": "railway-station-stand",
  "status": "ACTIVE",
  "evidenceStrength": 45,
  "contributorCount": 2,
  "latestObservationAt": "2026-12-20T12:00:00.000Z",
  "explanation": "Recently active — 2 independent reporters reported vehicles recently. Evidence strength: 45.",
  "recentObservations": [
    {
      "reportId": "b9c87fdf-7589-4466-920b-2763e75aac97",
      "eventType": "VEHICLE_SEEN",
      "reporterId": "anon-reporter-1",
      "receivedAt": "2026-12-20T11:57:00.000Z",
      "isDemonstrationData": true
    }
  ]
}
```

### `GET /stops/{stopId}/reports`

- **Path parameter**: `stopId`.
- **200 OK**: `{ "stopId": "railway-station-stand", "reports": [...] }`
- **400 Bad Request**: `{ "error": "stopId is required" }`

### `POST /observations`

- **Request body**:
```json
{
  "routeId": "railway-to-college",
  "stopId": "railway-station-stand",
  "eventType": "VEHICLE_SEEN",
  "reporterId": "pseudonymous-browser-id"
}
```
- **202 Accepted** (queued for asynchronous SQS FIFO processing):
```json
{
  "reportId": "b9c87fdf-7589-4466-920b-2763e75aac97",
  "accepted": true,
  "status": "PENDING",
  "evidenceStrength": 0,
  "explanation": "Observation received and queued for processing.",
  "receivedAt": "2026-12-20T12:00:00.000Z"
}
```
- **400 Bad Request**: Invalid JSON, Zod validation failure, unknown `routeId`, or `stopId` not belonging to `routeId`.
- **500 Internal Server Error**: Unhandled error (stack/message suppressed when `NODE_ENV === "production"`).

---

## Repository Structure

```text
HazeLink/
├── backend/
│   ├── src/
│   │   ├── config/              # Backend configuration helpers
│   │   ├── domain/              # catalog.ts, statusEngine.ts, types.ts
│   │   ├── handlers/            # health.ts, ingestion.ts, processor.ts, query.ts, staleData.ts
│   │   ├── repositories/        # dynamoRepository.ts (DynamoDB SDK v3)
│   │   ├── services/            # sqsService.ts (SQS FIFO SDK v3)
│   │   ├── utils/               # idGenerator.ts
│   │   ├── validators/          # observation.ts (Zod schema)
│   │   └── index.ts
│   ├── tests/
│   │   ├── domain/              # catalog.test.ts, statusEngine.test.ts
│   │   ├── handlers/            # ingestion.test.ts, awsFlow.test.ts
│   │   └── smoke.test.ts
│   ├── package.json
│   ├── tsconfig.json
│   └── vitest.config.ts
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── __tests__/       # DashboardDemo.test.tsx
│   │   │   ├── DashboardDemo.tsx
│   │   │   ├── Logo.tsx
│   │   │   └── RouteSelector.tsx
│   │   ├── api.ts               # Unified AWS / local demo API adapter
│   │   ├── localApi.ts          # In-memory demo store + status engine copy
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── index.css
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── infrastructure/
│   └── template.yaml            # AWS SAM template
├── docs/
│   └── ENGINEERING_DECISIONS.md
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

---

## Installation & Local Development

### Prerequisites

- **Node.js** `>= 20` and **npm**
- *(Optional, for SAM validation/build)* **AWS SAM CLI**

### 1. Clone and install dependencies

**macOS / Linux (bash):**
```bash
git clone https://github.com/nisatsama/HazeLink.git
cd HazeLink
cd backend && npm install
cd ../frontend && npm install
```

**Windows (PowerShell):**
```powershell
git clone https://github.com/nisatsama/HazeLink.git
cd HazeLink
cd backend; npm install
cd ../frontend; npm install
```

### 2. Run the frontend locally (Local Demonstration Mode)

No AWS account or `.env` is required to run the interactive demo locally:

```powershell
cd frontend
npm run dev
```

Open `http://localhost:5173`. The dashboard runs in **Local Demonstration Data** mode via `frontend/src/localApi.ts`, enforcing the same freshness, deduplication, and 2-reporter corroboration rules as the backend.

### 3. Build backend & frontend for production

```powershell
cd backend; npm run build
cd ../frontend; npm run build
```

---

## Configuration & Environment Variables

See [`.env.example`](.env.example) for placeholder values. **Never commit `.env` files or secrets.**

### Backend Lambda Environment Variables (managed by SAM in `template.yaml`)

| Variable | Description |
|---|---|
| `OBSERVATIONS_TABLE` | DynamoDB table name for observation records |
| `STOP_STATUSES_TABLE` | DynamoDB table name for derived stop statuses |
| `IDEMPOTENCY_TABLE` | DynamoDB table name for persistent report deduplication |
| `OBSERVATIONS_QUEUE` | SQS FIFO queue URL |
| `DEFAULT_CORS_ORIGIN` | Allowed frontend origin for CORS headers |
| `FRESHNESS_WINDOW_SECONDS` | Observation expiry window (default `600`) |
| `TAU_SECONDS` | Exponential decay constant (default `600`) |
| `MIN_REPORTERS` | Minimum independent reporters (default `2`) |
| `MIN_AGREEMENT` | Minimum agreement threshold (default `0.67`) |

### Frontend Environment Variables

| Variable | Description |
|---|---|
| `VITE_API_BASE_URL` | Optional API Gateway base URL (e.g., `https://<api-id>.execute-api.<region>.amazonaws.com/dev`). When omitted, the frontend automatically uses local demonstration mode. |

---

## Testing & Validation

Latest verified local check results:

| Check | Command | Result |
|---|---|---|
| **Backend unit & handler tests** | `cd backend && npm test` | **47/47 passed** across 5 files (`smoke.test.ts` 1, `catalog.test.ts` 6, `statusEngine.test.ts` 27, `ingestion.test.ts` 9, `awsFlow.test.ts` 4) |
| **Backend TypeScript check** | `cd backend && npm run typecheck` | **Passed** (`tsc --noEmit`, exit code `0`) |
| **Backend build** | `cd backend && npm run build` | **Passed** (`tsc` emitted `dist/handlers/{health,ingestion,processor,query,staleData}.js`) |
| **Frontend component tests** | `cd frontend && npm test` | **2/2 passed** (`DashboardDemo.test.tsx` in `jsdom`) |
| **Frontend TypeScript check** | `cd frontend && npm run typecheck` | **Passed** (`tsc --noEmit`, exit code `0`) |
| **Frontend production build** | `cd frontend && npm run build` | **Passed** (`vite build`, 36 modules transformed) |
| **Test coverage** | — | Not measured (no coverage script configured) |

**What the test suite validates:**
- Freshness decay and 10-minute window filtering, duplicate-reporter deduplication, conflicting reports (`CONFLICTING_REPORTS`), `UNKNOWN` on 0 or 1 reporter, and future-dated report safeguards (`statusEngine.test.ts`).
- Zod schema validation for all 5 event types and rejection of malformed inputs (`ingestion.test.ts`).
- Mocked AWS SDK wiring for `ingestion.handler` (`MessageGroupId: stopId`, `MessageDeduplicationId: reportId`), `processor.handler`, `query.handler`, and `staleData.handler` (`awsFlow.test.ts`).
- Frontend stop selection, missing-event validation, selection of all 5 event buttons, and submission status updates (`DashboardDemo.test.tsx`).

---

## AWS Integration & Deployment Status

> **Deployment Status Note:** AWS serverless architecture is implemented in code and validated using AWS SAM in AWS CloudShell. **Cloud deployment remains pending** because the account's AWS Organizations Service Control Policy (SCP) explicitly denied `cloudformation:CreateChangeSet`. Consequently, **no AWS infrastructure is currently deployed** and live AWS endpoints remain unverified.

| AWS Service | Resource / Identifier in `template.yaml` | Intended Responsibility |
|---|---|---|
| **Amazon API Gateway** | `HazeLinkApi` | Exposes REST endpoints with CORS and throttling (`50` req/s, burst `100`). |
| **AWS Lambda** | `HazeLinkQueryLambda`, `HazeLinkIngestionLambda`, `HazeLinkObservationProcessorLambda`, `HazeLinkStaleDataLambda` | Serverless compute (`nodejs24.x`, `128 MB`, least-privilege DynamoDB/SQS policies). |
| **Amazon SQS FIFO** | `HazeLinkObservationsQueue`, `HazeLinkObservationsDeadLetterQueue` | Per-stop ordered ingestion (`stopId` group, `reportId` dedup, 5 retries to DLQ). |
| **Amazon DynamoDB** | `Observations` (+ `reportId-index`), `StopStatuses`, `Idempotency` | On-demand (`PAY_PER_REQUEST`) persistence. |
| **Amazon EventBridge** | `HazeLinkStaleDataLambda` (`rate(1 minute)`) | Periodic stale-observation re-evaluation without DynamoDB TTL hacks. |
| **Amazon CloudWatch** | 4 `AWS::Logs::LogGroup` resources | Structured JSON logs with 14-day retention. |

---

## Security, Privacy, and Reliability

### Implemented Protections
- **Strict input validation:** Zod schema (`ObservationSubmissionSchema`) and catalogue validation (`DEMO_ROUTES`) reject unknown routes, stops, or event types.
- **Authoritative server timestamps:** Ingestion assigns `receivedAt` on the backend rather than trusting client clocks.
- **Two-layer idempotency:** SQS FIFO deduplication (`reportId`) plus persistent DynamoDB `Idempotency` table conditional writes (`attribute_not_exists(reportId)`).
- **Dead-letter queue:** Failed SQS processing retries up to 5 times before routing to `Observations-dlq.fifo`.
- **Least-privilege SAM policies & cost controls:** Read-only DynamoDB policies for `Query`, send-only SQS policy for `Ingestion`, `PAY_PER_REQUEST` DynamoDB billing, and 14-day CloudWatch log retention.
- **No secrets in source:** Configuration is injected via environment variables; no credentials or account IDs are committed.
- **Minimal structured logging:** Logs record `reportId`, `stopId`, and `eventType` without personal information.

### Recommended Production Controls (Not Yet Implemented)
- API Gateway WAF, per-IP/per-reporter rate limiting, and CAPTCHA/bot mitigation.
- Stronger reporter anti-abuse controls—**pseudonymous browser `reporterId` values stored in `localStorage` do not guarantee anonymity or Sybil resistance.**
- Encryption key management (KMS CMK) and automated CloudWatch alarms for DLQ depth and 5xx rates.

---

## Engineering Feasibility and Design Decisions

- **No operator API required:** Community observations provide situational evidence where official GTFS-Realtime or GPS feeds do not exist.
- **Pseudonymous reporter IDs reduce friction:** Commuters can contribute without account signup while still allowing the engine to deduplicate repeat submissions from one session.
- **Lightweight deterministic computation:** `statusEngine.process()` runs in milliseconds with zero ML inference overhead, fitting 128 MB AWS Lambda functions cleanly.
- **Asynchronous decoupling:** API Gateway + SQS FIFO absorbs bursty morning-commute writes (`202 Accepted`) while keeping per-stop status updates ordered (`BatchSize: 1`).
- **Explicit freshness evaluation over DynamoDB TTL:** EventBridge re-evaluates aging observations on a 1-minute cadence because DynamoDB TTL deletion is asynchronous and not guaranteed to fire within seconds of expiry.

*(Note: Technical feasibility of the architecture does not by itself prove real-world commuter adoption or field accuracy.)*

---

## Current Limitations and Known Challenges

1. **Cold-start problem:** New routes and stops lack enough contributors to pass `minReporters = 2`.
2. **Sparse participation:** Low report volume leaves stops in `UNKNOWN`.
3. **False or mischievous reporting:** Users can submit inaccurate observations.
4. **Pseudonymous identity limits:** `localStorage` reporter IDs are not Sybil-resistant; clearing browser storage generates a new ID.
5. **No geospatial verification:** The system does not verify that a submitter is physically near the selected stop.
6. **Illustrative catalogue only:** Currently ships with one illustrative route (`railway-to-college`) and three stops.
7. **No arrival ETAs or live vehicle tracking:** HazeLink reports recent stop-level conditions, not vehicle coordinates or arrival countdowns.
8. **Heuristic calibration:** `tauSeconds = 600`, `minReporters = 2`, and `minAgreement = 0.67` are heuristic parameters awaiting empirical calibration.
9. **No live browser screenshots in repo:** Screenshots of the running UI have not yet been captured and committed (a future `docs/screenshots/` gallery can be added once captured from `http://localhost:5173`).
10. **Pending cloud deployment:** Live AWS deployment and end-to-end cloud smoke tests remain blocked until `cloudformation:CreateChangeSet` is permitted.

---

## Future Roadmap

- [ ] Deploy SAM stack in an unrestricted AWS account and run live end-to-end API Gateway → SQS → DynamoDB verification.
- [ ] Add API Gateway WAF / per-reporter rate limiting and abuse-prevention controls.
- [ ] Add opt-in, privacy-preserving proximity checks to reduce off-site false reports.
- [ ] Support multi-route discovery, dynamic stop catalogues, and optional GTFS/operator feed fusion.
- [ ] Calibrate freshness and agreement thresholds against real commuter datasets.
- [ ] Add CloudWatch dashboards, DLQ alarms, and load/latency benchmarks.
- [ ] Capture and embed UI screenshots from local and deployed environments.

---

## Contributing

HazeLink is a hackathon prototype / proof of concept. Contributions, bug reports, and architectural feedback are welcome:

1. Fork the repository and create a feature branch.
2. Run `cd backend && npm test && npm run typecheck` and `cd frontend && npm test && npm run typecheck && npm run build` before opening a pull request.
3. Preserve the conservative status-engine rules (never weaken `UNKNOWN` or independent-reporter safeguards).

---

## License

No `LICENSE` file is currently present in the repository; open-source licensing is pending confirmation by the repository owner.

---

## Acknowledgements

Built for **WeMakeDevs Winter Hacks** to explore how uncertainty-aware software can make winter-fog commuting more transparent when official transit telemetry is unavailable.
