# Shuttle Connect — server

NestJS 11, deployed to AWS Lambda by SST. Request and response contracts come from
`@shuttle-connect/types`.

## Layers

```
src/domain/           entities, repository interfaces, domain errors, value objects
src/application/      use cases, one class per operation, depending only on interfaces
src/infrastructure/   DynamoDB, S3 and SQS adapters, DI modules, Lambda handlers
src/controller/       REST controllers, request DTOs, auth guard, exception filter
```

Dependencies point inwards: use cases never import an AWS SDK.

## Entry points

| Entry | Trigger |
|---|---|
| `function/lambda/{session,court,request,user}.lambda.ts` | API Gateway, one Lambda per feature |
| `function/stream/request-status-changed.handler.ts` | DynamoDB stream: notifications |
| `function/stream/session-schedule-changed.handler.ts` | DynamoDB stream: queues a re-sync after a reschedule |
| `function/queue/request-copy-sync.handler.ts` | SQS worker for that re-sync |

(paths under `src/infrastructure/`)

## Commands

From the repo root:

```bash
pnpm run build:types                       # compile the shared types first
pnpm --filter server test                  # Jest, no AWS needed
pnpm --filter server exec tsc --noEmit -p . # type check
pnpm run seed                              # random test sessions (dev stages only)
pnpm run seed:courts                       # load seed_data/court.json
npx sst shell -- pnpm --filter server resync-session <sessionId>  # repair a failed re-sync
```

`start:dev` needs SST's resource bindings: `npx sst shell -- pnpm run dev:server`. The usual way to
run the API is `pnpm run sst:dev`.

See the [database design](../../documentation/DATABASE_DESIGN.md).
