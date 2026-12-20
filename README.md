# Shuttle Connect

[![CI](https://github.com/hoangtan12314/shuttle-connect/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hoangtan12314/shuttle-connect/actions/workflows/ci.yml)

A web app for finding and hosting badminton sessions in Vietnam. Hosts post a session on a court,
players browse by district and ask to join, hosts approve, and everyone is notified when something
changes. Available in Vietnamese and English.

It is a serverless TypeScript monorepo on AWS: React on the front, NestJS on Lambda behind it, a
single DynamoDB table, and an event pipeline for the work that shouldn't happen inside a request.

## What it does

- Browse sessions by city and district; filter by day, time, price and level.
- Sign up, verify your email, sign in and reset a password on the app's own screens, backed by
  Amazon Cognito; first-time onboarding for skill level.
- Host a session: court, time, slots, prices, shuttlecock, minimum level, cover photo.
- Edit it later, including time and court (locked in the last 6 hours before it starts).
- Request to join, withdraw, and approve or reject requests (with undo).
- In-app notifications for every step of a request, and when a session is moved.

## Screenshots

| Browse sessions | Session details |
|---|---|
| ![Session list with district, time, price and date filters](documentation/images/browse.jpg) | ![A session with its slots, level, prices, host and join button](documentation/images/session-detail.jpg) |
| **Host a session** | **Your schedule** |
| ![New session form with the court list open](documentation/images/create-session.jpg) | ![Calendar of hosted sessions](documentation/images/host-schedule.jpg) |

## Architecture

```mermaid
flowchart LR
    U[Browser<br/>React SPA] -->|static files| CF[CloudFront]
    U -->|"sign up, sign in"| COG[Cognito]
    U -->|"REST /api/v1 + ID token"| API[API Gateway]
    API --> L["Lambda per feature<br/>session · court · request · user<br/>(NestJS)"]
    L --> DB[(DynamoDB<br/>single table)]
    L -->|cover photos| S3[(S3)]
    U -->|images| CDN[CloudFront] --> S3
    DB -->|stream| N[Lambda: notifications]
    N --> DB
    DB -->|stream| P[Lambda: schedule producer]
    P --> Q[[SQS]]
    Q --> W[Lambda: worker]
    W --> DB
    Q -.->|after 5 failures| DLQ[[Dead-letter queue]]
    DLQ -.-> A[CloudWatch alarm → email]
```

Infrastructure is code (`infra/`, [SST](https://sst.dev)).

## Engineering highlights

**Rescheduling that converges.** Each join request keeps its own copy of the session's court and time,
so a player's list needs no extra reads. When a host moves a session, a DynamoDB stream triggers a
producer that sends one SQS message per request. The worker ignores the values in the message and
copies the session's *current* state, so retries, duplicates, late and out-of-order messages all end
at the same correct result. A version counter on the session suppresses the notification (never the
data sync) for a move that has since been superseded.

**Idempotent notifications, and why not FIFO.** Notification keys are derived from the stream event
and written conditionally, so a redelivered message can't notify twice. With duplicates harmless and
order irrelevant, a standard queue is enough; FIFO would add blocking and cost for nothing. Failed
work lands in dead-letter queues with alarms.
[Design notes](documentation/DATABASE_DESIGN.md).

**Single-table DynamoDB with guarded writes.** Slot counts change through transactions and conditional
writes, so concurrent approvals can't overfill a session. Index keys are explicit attributes, so an
item appears in an index only when the code decides it should.

**Limits and uploads.** Per-user rate limits (a DynamoDB counter) on session creation and cover
uploads, caps on how often a player can rejoin, and its own API throttle for the upload route. Covers
are resized in the browser and proxied through the API, so every upload is authenticated, limited and
logged.

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, Vite, TypeScript, TanStack Router and Query, Zustand, Tailwind CSS 4, shadcn/ui, React Hook Form, Zod. Organised with Feature-Sliced Design |
| Backend | NestJS 11 on AWS Lambda, Clean Architecture (domain, application, infrastructure, controller) |
| Data and events | DynamoDB (single table, streams), SQS, S3 |
| Auth | Amazon Cognito (SRP sign-in through AWS Amplify Auth), tokens verified in the API |
| Infrastructure and delivery | SST, CloudFront, CloudWatch, SNS, GitHub Actions |
| Testing | Jest unit tests on the server, Vitest on the frontend |

```
packages/frontend   React app
packages/server     NestJS API, stream and queue handlers
packages/types      request/response contracts shared by both
infra/              AWS resources
bruno/              API request collection
documentation/      design notes and the deployment guide
```

## Running it

You need Node 22, pnpm, and an AWS account with credentials configured: development runs against real
AWS resources in your own stage, with Lambda code executed on your machine.

```bash
pnpm install
pnpm run sst:dev      # deploys your stage and starts the app on http://localhost:5173
```

Sign up in the app, then in a second terminal add sample data:

```bash
cp packages/server/seed_data/court.sample.json packages/server/seed_data/court.json
pnpm run seed:courts  # made-up sample courts
pnpm run seed         # 10 random sessions over the next 7 days
```

Tests (no AWS needed):

```bash
pnpm run build:types && pnpm --filter server test
```

`pnpm run sst:remove` deletes your stage's resources.

## Status

- Working end to end on a development stage.
- Deployed to production. CI checks every push and pull request; releases go out from `main`
  ([guide](documentation/DEPLOYMENT.md)).
- Not built yet: an admin role (courts are added by script).
- To clean up: some older lint findings, and the frontend tests cover only the sign-in flow, the API
  client and notification read state so far.

The court list used for development (seen in the screenshots) is not included; the repository ships
made-up sample courts instead.

## How I used AI

I built this with [Claude Code](https://claude.com/claude-code) as a pair programmer, as the commit
history shows. Claude wrote much of the implementation; I set the direction, chose between the design
options, reviewed changes before they were committed, tested them against AWS, and worked through the
reasoning behind them. `CLAUDE.md` holds the project instructions it works from.

## License

[MIT](LICENSE)
