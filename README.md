# HazeLink

**Don't wait blindly. Know what commuters have actually observed.**

HazeLink is a community-powered shared transportation reliability platform. It helps commuters understand the current operating conditions of informal shared transportation services (shared autos, e-rickshaws, fixed-route shared vehicles) during winter fog, poor visibility, and unpredictable conditions.

Unlike conventional navigation apps that depend on GPS feeds, official timetables, or operator integrations, HazeLink collects observations directly from commuters and runs them through a deterministic, uncertainty-aware status engine.

## Primary differentiator

The status engine never pretends to know what it cannot establish from evidence:

- **Freshness** — old observations expire
- **Independent corroboration** — one report is never enough for a confident status
- **Agreement** — contradictory reports surface as `CONFLICTING_REPORTS`
- **Explicit UNKNOWN** — shown when evidence is insufficient
- **Evidence strength** — a 0–100 score, explicitly not a probability

## Tech stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Lucide React
- **Backend:** Node.js, TypeScript, AWS Lambda, AWS SDK v3
- **Infrastructure:** AWS SAM (API Gateway, Lambda, SQS FIFO, DynamoDB, EventBridge Scheduler, CloudWatch)
- **Testing:** Vitest
- **Hosting:** AWS Amplify Hosting (frontend)

## Repository structure

```
hazelink/
├── frontend/          # React web application
├── backend/           # Lambda handlers, domain services, repositories
├── infrastructure/    # AWS SAM template (template.yaml)
├── scripts/           # demo seeding and test scenarios
├── docs/              # architecture, API, data model, decisions
├── package.json       # root scripts
├── .env.example
├── .gitignore
└── README.md
```

## Development commands

```bash
# Root
npm install            # install all workspace dependencies
npm run test           # run backend tests
npm run test:frontend  # run frontend tests

# Backend
cd backend && npm install
npm run test           # vitest
npm run typecheck      # tsc --noEmit
npm run build          # tsc (compile lambdas)
npm run lint           # eslint

# Frontend
cd frontend && npm install
npm run dev            # vite dev server
npm run build          # vite build
npm run typecheck      # tsc --noEmit
npm run lint           # eslint

# Infrastructure (requires AWS SAM CLI + AWS credentials)
cd infrastructure && sam validate
```

## AWS deployment

Deployment requires AWS credentials and the AWS SAM CLI. Neither is installed in this environment, so deployment has not been performed. See `docs/` for deployment instructions once credentials are available.

## Demo data

Seeded/simulated observations are clearly labelled as community demonstration data — never presented as actual commuter reports.

## Git

- Active branch: `feature/hazelink-winter-hacks`
- Main branch: untouched
- No force-pushes