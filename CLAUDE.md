# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Shuttle Connect — a badminton session-booking app. pnpm workspace monorepo with a NestJS backend deployed to AWS Lambda via SST with Cognito for authentication, a React 19 + Vite frontend using Feature-Sliced Design, and a shared types package. Infra (`infra/`, `sst.config.ts`) lives at the repo root, not inside a package.

```
packages/
  frontend/   React 19 + Vite, Feature-Sliced Design — see packages/frontend/README.md
  server/     NestJS, Clean Architecture layout, deployed both as a normal app and as a Lambda
  types/      @shuttle-connect/types — shared request/response contracts + enums, consumed as compiled JS
infra/        SST resource definitions (Dynamo table, API Gateway, Lambda functions, Cognito user pool, frontend static site)
sst.config.ts SST app entry — imports ./infra to register resources
bruno/        Bruno API collection for the local and deployed API — see bruno/README.md
documentation/DATABASE_DESIGN.md   DynamoDB single-table design rationale — read this before touching the data model
```

## Commands

Run from repo root unless noted. `pnpm --filter <name>` targets one package (`frontend`, `server`, or `@shuttle-connect/types`).

```bash
pnpm install                # installs all workspace packages
pnpm run build:types        # compiles @shuttle-connect/types to dist/ — required before the others can pick up type changes
pnpm run dev:server         # builds types, then `nest start --watch`
pnpm run dev:frontend       # builds types, then `vite`
pnpm run build:frontend     # builds types, then frontend production build

pnpm run sst:dev            # builds types, then `sst dev` (Live Lambda dev mode against real AWS resources)
pnpm run sst:deploy         # builds types, then `sst deploy`
pnpm run sst:remove         # `sst remove`

pnpm run seed               # 10 random test sessions on your personal stage (--dry-run to preview)
pnpm run seed:courts        # load your git-ignored seed_data/court.json (see court.sample.json); --dry-run to preview
```

Inside `packages/frontend`:
```bash
pnpm run dev                # vite (no SST bindings needed to boot, unlike the server)
pnpm run build              # tsc -b && vite build
pnpm run lint                # eslint . — not in CI yet (known findings)
pnpm run lint:fsd            # steiger ./src — Feature-Sliced Design architecture linter, separate
                              #   from `lint` on purpose (see the FSD section below)
pnpm run test                # vitest run (MSW-backed)
pnpm run test:e2e            # playwright test — needs the real API running (`pnpm run sst:dev`)
pnpm run format              # prettier --write .
```

`dev:server` and `start:dev` can't boot bare: the DynamoDB and Cognito providers read SST's `Resource[...]`, so run them with SST bindings — `npx sst shell -- pnpm run dev:server`. The local server also skips `ResponseTransformInterceptor` (see the entrypoints section), so its success responses aren't wrapped in `{ success, data }` the way the deployed API's are.

Inside `packages/server`:
```bash
pnpm run start:dev          # nest start --watch (only if @shuttle-connect/types is already built)
pnpm run build              # nest build -> dist/ (not what actually runs in Lambda, see below)
pnpm test                   # jest unit tests (src/**/*.spec.ts), no AWS needed
```

Inside `packages/types`, `pnpm run build` (`tsc -p tsconfig.json`) must be re-run any time its source changes — nothing else watches it automatically.

## Architecture

### The `@shuttle-connect/types` build step is load-bearing, not optional

This package's `package.json` points `main`/`types` at `dist/index.js` / `dist/index.d.ts`, not raw `src/`. It must be compiled before `server` or `frontend` can see changes to it. This isn't a style choice: raw `.ts` barrel files (`export * from './enums'`) only resolve under Node's lenient CommonJS rules, and both Node's native `.ts` execution *and* SST's esbuild Lambda bundler apply strict resolution once they detect ESM syntax — a bare directory import breaks under that. Giving the package a real compiled `dist/` output sidesteps the whole problem. If you add new exports to `packages/types/src`, run `pnpm run build:types` (or the affected `dev:*`/`sst:*` script, which does it for you) before expecting other packages to see them.

**The package builds to two output formats, not one.** `pnpm run build` runs `tsc -p tsconfig.json` (CommonJS, `nodenext`, → `dist/`) *and* `tsc -p tsconfig.esm.json` (real ESM, `module: ESNext`, → `dist/esm/`). `package.json`'s `exports` map picks between them: `require` → `dist/index.js` (what `server` and the esbuild Lambda bundler consume via `require()`), `import` → `dist/esm/index.js` (what `frontend`'s Vite dev server consumes). The ESM build exists only because Vite's dev-time dependency pre-bundler (esbuild) can't statically detect named exports through `tsc`'s multi-level CommonJS `__exportStar(require(...))` barrel chains (`index.js` → `enums/index.js` → `court.enum.js`) — it silently falls back to `export default` only, which breaks any `import { Area } from '@shuttle-connect/types'` in the browser with "does not provide an export named." Node's own CJS↔ESM interop (used by `server`) doesn't have this limitation, which is why this only ever shows up on the frontend side. If you add a new tsconfig or build step to this package, keep both outputs — removing the ESM build silently reintroduces this failure mode in `pnpm run dev:frontend`/`sst:dev` without touching anything in `frontend` itself.

### Cross-package dependency declarations must be explicit

Every package that imports something — including `@shuttle-connect/types` and `sst` (used in `server`'s DynamoDB table-name provider via `import { Resource } from 'sst'`) — must declare it in its own `package.json`. pnpm does not hoist packages into a workspace member's `node_modules` unless that member's manifest lists it; anything that resolves without being declared is only doing so by accident (Node/esbuild walking up to a parent directory's `node_modules`), which breaks the moment the package is built or deployed in isolation from the rest of the monorepo.

### `moduleResolution` differs per package on purpose

`tsconfig.base.json` sets `"module": "ESNext"` / `"moduleResolution": "Bundler"` — correct for `frontend`, where Vite's own bundler does real resolution and TypeScript only type-checks (`noEmit: true`). `server` and `types` override this to `"nodenext"`, because their compiled output is what Node actually executes directly (no bundler in front) — this makes relative-import extension and directory-resolution rules exactly as strict as Node's real runtime behavior. Don't copy import styles between `frontend` and `server` assuming they're interchangeable.

### Frontend: Feature-Sliced Design (FSD)

All routes are implemented; `packages/frontend/README.md` lists the few gaps and the known lint
findings.

Layers, each only allowed to import from the layers below it (enforced by `steiger`, run via
`pnpm run lint:fsd`, kept separate from `pnpm run lint` since it's an architecture-completeness
check, not a code-quality one):

```
app/        composition root — providers, router (TanStack Router, file-based under app/routes/),
            global styles (Tailwind v4, CSS-variable theme)
pages/      one slice per screen, segmented as pages/<name>/ui/<Name>Page.tsx + index.ts
widgets/    large page sections combining an entity + a feature (e.g. session-browser)
features/   one user action per slice — a verb (join-session, decide-request, create-session)
entities/   one domain noun per slice — model + read queries (TanStack Query) + display UI
            (session, request, court, user)
shared/     no business knowledge — shadcn/ui primitives, the api client, env config
```

A slice's internals are split into segments (`ui/`, `api/`, `model/`, `lib/`, `config/`) and expose
only an `index.ts` public API — other slices import `@/entities/session`, never
`@/entities/session/ui/SessionCard` directly. Maps onto the backend's Clean Architecture you
already know: `entities/` ≈ `domain/`, `features/` ≈ `application/` use cases (one per action),
`pages/`+`app/routes/` ≈ `controller/`, `shared/api` ≈ `infrastructure/`.

`steiger` is zero-config — it recognizes the standard FSD layer names directly, no
`steiger.config.ts` exists or is needed. A clean scaffold still reports "insignificant slice"
warnings on every slice nothing imports yet (expected, resolves itself as slices get wired
together) and one accepted nitpick on `app/providers`'s segment name (not a canonical
`ui`/`api`/`model` name, but the conventional FSD exception for cross-cutting app setup).

Stack: shadcn/ui on Tailwind v4 (`shared/ui`, components copied into the repo, not a black-box
dependency), TanStack Router + TanStack Query, Zustand (client-only global state — most state is
either server state via Query or local `useState`), AWS Amplify's Auth module (`aws-amplify/auth`) for
sign-in, React Hook Form + Zod. Response envelope consumed via `shared/api/client.ts`'s
`apiRequest<T>()`, which unwraps `ApiSuccessResponse<T>`/throws `ApiError` (carrying `.code`,
comparable against the shared `ErrorCode` enum) on `ApiErrorResponse` — the same contract
`GlobalExceptionFilter` produces server-side.

**Cursor rule.** Tailwind's preflight resets `<button>` to the default arrow cursor, so pointers
have to be added deliberately:
- **Pointer (`cursor-pointer`):** anything clickable that isn't a link (buttons, icon/close
  buttons, plain `<button>`s); choice controls (select box and options, radio, checkbox, switch,
  toggle/toggle group, tabs, segmented controls); menu items and menu/popover triggers; a label
  wrapped around a radio/checkbox/switch; whole cards or rows that act as one link or button;
  native sub-controls (`file:cursor-pointer`, `[&::-webkit-calendar-picker-indicator]:cursor-pointer`).
- **No pointer:** text-entry areas (keep the text cursor); `<a>`/`<Link>` (browsers already show a
  pointer, so it's optional unless styled as a button); hover-only elements like Radix Select's
  scroll arrows; display-only text, badges and tags.
- **Disabled:** `disabled:cursor-not-allowed`, or `pointer-events-none` if the control should
  ignore the mouse entirely.
- **Where:** in the `shared/ui` primitive, so every use inherits it, not in each feature's
  `className`. Plain `<button>`s, and labels around choice controls, carry it themselves (don't
  put it on `Label` globally; most labels belong to text fields).

**Mobile content rule.** A layout that works at desktop width can still break at ~400px even
when nothing technically overflows the viewport — content inside a container can get squeezed
until it's unreadable, which `overflow-x`/gutter checks don't catch. When generating a UI,
actively look for this instead of just checking the page doesn't scroll sideways:
- **Prefer shorter copy over truncation.** A tab/label that's fine at desktop width
  (`"My Joined Sessions (5)"`) can crowd out its siblings at phone width. Don't add a
  page-specific long label when a shorter one already exists elsewhere for the same concept —
  `widgets/my-sessions-calendar`'s tabs reuse the same `tagJoined`/`tagHosted` i18n keys its own
  cards already use ("Joined"/"Hosted"), instead of a separate, longer `tabJoined`/`tabHosted`
  pair.
- **Don't let a layout squeeze an unbounded number of same-row items — restructure instead.** A
  calendar library (or similar) that lays out N overlapping items by dividing the available
  width by N will silently stop being readable past 2-3 items, with no error to catch it, and
  capping the visible count (e.g. FullCalendar's own `eventMaxStack` + "+N" popover) still only
  buys a little headroom before the same problem returns at the next narrower breakpoint.
  `widgets/my-sessions-calendar` instead clusters overlapping sessions in code
  (`clusterOverlappingEvents`) so FullCalendar only ever renders ONE non-overlapping box per
  cluster, with the rest reachable through a small "N sessions at this time" disclosure
  (`OverlapDisclosure`) that opens a dialog — no squeeze at any width, because nothing is ever
  actually laid out side by side.
- **Verify at phone width before calling a page done**, the same way `artifact-design` already
  requires for artifacts — don't assume a `flex-wrap`/`grid-cols-1` breakpoint is sufficient
  without actually checking what's inside each cell at ~400px.

`infra/web.ts` deploys the frontend as an `sst.aws.StaticSite` and injects `VITE_API_URL` /
`VITE_COGNITO_*` as real env vars via `dev.command`, so `pnpm run sst:dev` starts Vite with live
values — no hand-maintained `.env` for the deployed API/Cognito client id. Local-only `pnpm run
dev` (outside `sst:dev`) still needs a `.env.local` for these, since SST isn't injecting anything
in that path.

### Server: Clean Architecture layering

```
domain/           entities (Session, Court, User, Request), repository interfaces, domain errors, value objects
application/      use cases — one class per operation, injected with a repository interface (not a concrete implementation)
infrastructure/   DynamoDB repository implementations, NestJS DI modules (ioc/), Lambda entrypoint, REST interceptor
controller/       NestJS controllers, request DTOs (class-validator), the global exception filter
```

Vertical slices (controller → use case → repository → DynamoDB) exist for `session` (browse by district, get, create, host-only update via `PATCH /sessions/:id` including time/court, cover upload, my hosted sessions), `court` (list, get, create), `request` (create, mine, host's list, decide/undo, withdraw), `user` (me, update, onboarding) and `notification` (list, mark read). Nothing deletes sessions or courts.

Domain entities follow one consistent shape: private constructor, `static create(props)` (validates and throws domain errors), `static fromPersistence(props)` (no validation, used when rehydrating from storage), and `toJSON()`. Repositories are interfaces defined in `domain/`, bound to a DI token (`Symbol`, e.g. `SESSION_REPOSITORY`) and implemented in `infrastructure/dynamodb/`. When adding a repository method, register any new providers it needs in the relevant `infrastructure/ioc/*.module.ts` — a provider that exists but isn't added to a module's `providers` array fails at DI resolution time (or per-request, for constructor-injected dependencies deeper in the chain), not at compile time.

Two conventions exist because of how the server is bundled, and both fail only *after* deploy or silently:

- **Always inject with an explicit `@Inject(...)`**, even for concrete classes (`@Inject(CreateRequestUseCase)`, `@Inject(Reflector)`). SST bundles the Lambda with esbuild, which doesn't implement `emitDecoratorMetadata`, so Nest never receives `design:paramtypes`. Type-only injection works under `nest start`, then fails in the deployed Lambda with "Nest can't resolve dependencies". The same gap is why `ValidateBodyPipe` is handed its class explicitly instead of relying on the global `ValidationPipe`.
- **Annotate types wherever inference would fall back to `any`.** `server`'s tsconfig sets `noImplicitAny: false`, so an unannotated `let claims;` compiles even when the real type wouldn't — ID-token claims are typed `Json` by `aws-jwt-verify`, not `string`.

### Error handling: domain error hierarchy → HTTP status

`DomainError` (abstract, carries a `code`) → category subclasses `NotFoundError` / `ValidationError` / `ConflicError` (all abstract) → concrete errors (e.g. `EntityNotFoundError extends NotFoundError`). `GlobalExceptionFilter` (`controller/filters/`) maps by class to an HTTP status — `ValidationError` 400, `UnauthorizedError` 401, `ForbiddenError` 403, `NotFoundError` 404, `ConflicError` 409, other `HttpException`s keep their own status, anything else 500 — and shapes the JSON body as `ApiErrorResponse` from `@shuttle-connect/types`. To get a specific status code for a new error, extend one of the category classes, not `DomainError` directly. `UnauthorizedError` and `ForbiddenError` are the exception: they are concrete classes extending `DomainError` directly, matched by name, so extend those for new 401/403 errors. Infrastructure errors are not mapped: an AWS SDK exception (e.g. the `ConditionalCheckFailedException` from a duplicate `POST /requests`) becomes a logged 500 unless the repository translates it into a domain error. Successful responses are wrapped by `ResponseTransformInterceptor` into `ApiSuccessResponse<T>` (`{ success: true, data }`) — both response shapes live in `@shuttle-connect/types` so `frontend` can consume the same contract.

### Auth: Cognito user pool + a global `AuthGuard`

Cognito stores passwords, emails codes and issues tokens; **our server never sees a password**. The sign-in screens are our own (`/login`, `/signup`, `/verify`, `/forgot-password`; one `features/*` slice per action inside `widgets/auth-layout`) and call Cognito from the browser through `aws-amplify/auth` (SRP, so the password isn't sent even to Cognito at sign-in; sign-up and reset do send it, over TLS). Amplify keeps and refreshes the tokens; `features/auth`'s store only mirrors "signed in or not", and `shared/api/client.ts` asks `fetchAuthSession()` for the ID token. `infra/auth.ts` defines the user pool (email sign-in; `name` is a **required** attribute, collected on `/signup` and copied into the profile on first request) and a `Web` app client (`preventUserExistenceErrors`, so a wrong password and an unknown email look the same). The client keeps its OAuth callback URLs (from `infra/site.ts`) though nothing uses the hosted pages now. Required attributes are immutable once a pool exists — changing them means replacing the pool, which destroys every user and changes every `sub`. The pool sends email through Cognito's built-in sender, which has a low daily limit (switch to SES before real users). The four feature Lambdas link `userPool` and `userPoolClient` (`auth-handler` doesn't, see below), so code reads `Resource['shuttle-connect-user-pool'].id` and `Resource.Web.id`; the `Resource` key is the string passed to the SST constructor / `addClient`, not the exported variable name.

**One signed-out endpoint touches the pool.** An unverified sign-up keeps the password and name typed
then, possibly by someone else, so a repeat sign-up replaces it: `POST
/auth/discard-unfinished-sign-up` (`auth-handler`) deletes the user only if its status is
`UNCONFIRMED`, answers the same whatever it found, and is limited per email and per route. That
Lambda gets the pool id as `USER_POOL_ID` plus `AdminGetUser`/`AdminDeleteUser`, and must **not**
`link` the pool: an SST link grants `cognito-idp:*`, which the other API Lambdas currently have.

Flow: the frontend sends the **ID token** as `Authorization: Bearer` — not the access token, because provisioning a user needs `email`/`name`, which access tokens don't carry. `AuthGuard` (`controller/guard/`) verifies it locally with `aws-jwt-verify` (`CognitoTokenVerifierProvider` in `infrastructure/auth/`, which `hydrate()`s the JWKS once at startup). `ResolveCurrentUserUseCase` then maps the Cognito `sub` to an internal user id, creating the user on first sight, and the guard sets `request.user = { id, externalAuthId }`. Controllers read it with `@CurrentUser()`; a route opts out with `@Public()`. A bad token is a 401, but failing to *reach* Cognito (`FetchError`) is deliberately left as a 500 — it's our outage, and a 401 would send the client into a pointless re-login.

Users have two ids on purpose. A user is `USER#<internalId>` (a `randomUUID()`) plus an `AUTH#<cognitoSub>` pointer item (`app_user_id` → internal id), written in one transaction. `user_id` on Session/Request items is meant to be the internal id, so nothing outside the guard depends on Cognito. First-request provisioning can race (two parallel first calls both find no user); the `attribute_not_exists` conditions let exactly one write win, and the loser re-reads with `ConsistentRead: true`.

`SessionModule`, `CourtModule` and `RequestModule` all `imports: [AuthModule]` (Nest dedupes it into one instance), so the guard is live in every API Lambda. `GET /sessions`, `GET /sessions/:id`, `GET /courts` and `GET /courts/:id` are `@Public()`; everything else requires a token. Controllers read the caller with `@CurrentUser()` and pass `user.id` through — `SessionController.createSession`, `CreateRequestUseCase.execute(userId, input)` — so the old hardcoded `'1234'`/placeholder-constant ids are gone.

### Data-model conventions that are easy to break

`documentation/DATABASE_DESIGN.md` has the full rationale, including the `USER#`/`AUTH#` items above.

- `created_at` is a plain epoch-ms **number**, and place is stored as `location` (`"<CITY>#<DISTRICT>"`, e.g. `"HCM#HCM_DISTRICT_10"`). Domain and API types use `Date`/`string` and `city`/`district`; only the mappers convert (`toLocationKey`/`fromLocationKey` in `infrastructure/dynamodb/mapper/`). `City` values are short codes (`HCM`, `HN`, `DN`) — that is the wire contract.
- **GSI keys are explicit, generic attributes (`GSI1PK`/`GSI1SK`, `GSI2PK`/`GSI2SK`) written by `mapper/index-keys.ts`, never derived from a business field's name.** An item is in an index only if a repository/mapper actually calls one of those builders for it — not because it happens to carry certain field names. `GSI1` holds sessions (`SLOC#<city>#<district>`, sort by `start_time`) and courts (`CLOC#<city>#<district>`, sort by `created_at`) in separate partitions of one index; `GSI2` holds a user's hosted sessions (`USER#<id>` / `SESSION#<start_time>`) and join requests (`USER#<id>` / `REQUEST#<session_start_time>`), also in one partition, sorted together. `AUTH#` pointers and `USER#` items carry no GSI keys at all. See `documentation/DATABASE_DESIGN.md`.

### Server has two kinds of entrypoint

- `main.ts` — full `AppModule` via `NestFactory.create`, for local dev. It registers its own `ValidationPipe` and `GlobalExceptionFilter` but **not** `ResponseTransformInterceptor`, so local success responses aren't wrapped and differ from the deployed API.
- `infrastructure/function/lambda/{session,court,request,user,auth}.lambda.ts` — one Lambda per feature. Each bootstraps **only its own module** (not `AppModule`) through the shared `bootstrapNestApp` in `config.lambda.ts` (global `ValidationPipe`, `ResponseTransformInterceptor`, `GlobalExceptionFilter`, the `api` prefix + URI versioning) and wraps it with `@codegenie/serverless-express`. `infra/function.ts` declares the five functions and `infra/api.ts` routes `/api/v1/sessions`, `/api/v1/courts`, `/api/v1/requests`, `/api/v1/users` and `/api/v1/auth` to them. A new feature module doesn't reach the deployed API unless it gets its own Lambda entry, an `infra/function.ts` function and `infra/api.ts` routes. Each entry caches the bootstrapped server in a module-level variable, so only a cold start pays for Nest's DI setup, including async providers such as the Cognito verifier's `hydrate()`.

### API versioning: everything is under `/api/v1`

Every route is `/api/v1/...`. Two places define this and must agree. On the server, `setGlobalPrefix('api')` plus `enableVersioning({ type: VersioningType.URI, defaultVersion: '1' })` in both `config.lambda.ts` and `main.ts`: Nest builds prefix, then version, then controller path, and controllers carry no version, so they all default to v1. In infra, the `v1(method, path, fn)` helper in `infra/api.ts` prefixes every API Gateway route with `/api/v1`. A route present in one but not the other fails only after deploy (a 404 from the gateway, or the Lambda receiving a path no controller matches). The frontend's `VITE_API_URL` already ends in `/api/v1` (`infra/web.ts`), so client code calls `'/sessions'`, not `'/api/v1/sessions'`; a local `.env.local` must do the same. Bruno environments keep the bare host in `baseUrl`, and `collection.bru` derives `apiUrl = baseUrl + "/api/v1"`, which every request uses. For a future breaking change, add `@Version('2')` to just the changed handlers (they then serve `/api/v2/...`) plus matching gateway routes; everything else stays v1.

### Infra (SST, the "ion" generation; see `package.json` for the version)

`sst.config.ts` (repo root) just does `await import("./infra")` in `run()` — every file under `infra/` registers its resources as a module-load side effect via `infra/index.ts`'s barrel export; a resource file not re-exported there never gets deployed. `infra/function.ts` bundles each Lambda straight from server's TypeScript source via esbuild (no `nest build`/`tsc` step involved) and explicitly excludes some packages from the bundle (`@aws-sdk/*`, unused `@nestjs/microservices` and `@nestjs/websockets` subpaths) via `nodejs.esbuild.external`. `infra/database.ts` defines the single DynamoDB table and its 2 GSIs — see `documentation/DATABASE_DESIGN.md` for the full access-pattern rationale; the session-to-request denormalization sync is implemented, the court and user ones are not. `infra/auth.ts` defines the Cognito pool and client; its hosted-UI domain prefix (`shuttle-connect-<stage>`) is unique across all AWS accounts, so a first deploy can fail on a name clash. `infra/web.ts` defines the frontend as an `sst.aws.StaticSite`, injecting `VITE_API_URL`/`VITE_COGNITO_*` via `environment` and using `dev.command` so `sst dev` runs the real Vite dev server rather than trying to deploy a static build. `.sst/` is gitignored; `sst-env.d.ts` (generated in every package, auto-injected `Resource` types) is committed for CI — never hand-edit either. **`infra/api.ts` routes by explicit method (`GET /sessions`, `POST /sessions`, ...), never `ANY`.** `sst.aws.ApiGatewayV2`'s `cors` option only auto-answers `OPTIONS` preflight requests when no route explicitly matches `OPTIONS` for that path; an `ANY` (or any route including `OPTIONS` in its method set) swallows the preflight itself and forwards it to the Lambda/`AuthGuard`, which has no `OPTIONS` handler and fails the preflight with a non-2xx status — the browser then reports it as a CORS error even though the actual CORS headers/config are fine. Keep new routes to the specific methods the controller defines.

### Session cover photos: S3 + CloudFront, proxied through the API

`infra/storage.ts` defines a private media bucket and a CloudFront `Router` in front of it.
Uploads are **one step, proxied through our own Lambda** rather than a presigned URL the browser
posts to S3 directly:
`PATCH /sessions/:id/cover` (host only, before the session starts, multipart/form-data field
`file`) resizes nothing itself — the browser already resized to WebP/JPEG via
`shared/lib/resize-image.ts` (which also strips EXIF/GPS) — checks size (`MAX_COVER_BYTES`) and
content type, writes the file under `covers/<sessionId>/<uuid>.<ext>` with `PutObjectCommand`,
and sets `cover_key` on the session (conditional write, capped by
`MAX_COVER_CHANGES_PER_SESSION`), deleting the previous cover.

**Why proxy instead of a presigned URL**, given a presigned POST is the more common pattern for
uploads: it's the right call for *large* files (avoids paying for gigabytes of transfer through
compute), but covers are capped at 2 MB after the browser's resize — comfortably under both API
Gateway's 10 MB request limit and Lambda's 6 MB synchronous payload limit. At that size, proxying
removes a real gap a presigned-ticket design has: once issued, a ticket can be replayed against
S3 directly any number of times within its expiry, invisibly to our Lambda, our rate limiter, and
our logs. Proxying means every upload attempt *is* an authenticated API call — automatically
rate-limited, automatically logged, with no separate ticket to steal. Don't copy this pattern for
a feature with large files (video, attachments) — go back to a presigned URL for those.

`FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_COVER_BYTES } })` in
`SessionController` parses the multipart body; `memoryStorage()` because the file only needs to
live in memory long enough to hand to S3, never touching Lambda's `/tmp`. Use cases talk to a
`CoverStorage` port (`domain/session`, just `put`/`delete` now), implemented in
`infrastructure/s3/`. The bucket has no browser-facing CORS at all (`cors: false`) — nothing
browser-originated reaches it directly anymore, so there's no private `uploads/` prefix, no
lifecycle-expiry rule, and no key-ownership check to maintain; every object under `covers/` was
already validated before it was ever written.

**Rate limits.** `UploadCoverUseCase` and `CreateSessionsUseCase` call
`RateLimiter.consume(subject, action, rule)` first (a DynamoDB fixed-window counter, `RATE#<subject>`
items; see `documentation/DATABASE_DESIGN.md`). Over the limit → 429 `RATE_LIMITED`, which the
frontend already translates. These limits run *inside* the Lambda, so they bound what one account
can make us do, but they **can't** keep a flood from spending API Gateway's throttle: HTTP APIs have
no per-client throttling (that needs WAF in front of the API). So the cover route has its own tight
route-level throttle in `infra/api.ts`, keyed by the exact path (`PATCH /sessions/{id}/cover`,
registered ahead of the `PATCH /sessions/{proxy+}` catch-all so withdraw/decide-request don't share
or dilute that budget). A flood can only slow cover uploads, never the rest of the API. Keep that
route explicit, or the throttle stops targeting it.

**A Lambda that reads sessions must link `mediaCdn`, even if it never serves a photo.**
`SessionMapper.toResponse` builds a session's `coverUrl` from `Resource['shuttle-connect-media-cdn']`
(`infrastructure/s3/media-url.ts`), lazily and *only for a session that has a cover*. So an
unlinked Lambda works fine until the first covered session passes through it, then every call on
that session 500s with `"shuttle-connect-media-cdn" is not linked` -- data-dependent, so it
slips past testing on photo-less sessions. Any function whose module provides `SESSION_REPOSITORY`
needs the link: today that's `session-handler` and `request-handler` (`infra/function.ts`), the
`request-status-changed` stream subscriber (`infra/notification.ts`) and the `request-copy-sync`
queue worker (`infra/fanout.ts`). The schedule fan-out's *producer* never loads a session, so it
doesn't link it.

### Rescheduling a session, the fan-out queue, and the DLQs

A session's time and court are editable (`PATCH /sessions/:id`) only while its start is more than
`SCHEDULE_LOCK_HOURS` (6, the same number as the withdraw cutoff) away, and the new start must be
too. Request items copy the session's court and time, so after the edit a pipeline re-copies them:
DynamoDB stream -> `session-schedule-changed` (producer, one SQS message per request) ->
`request-copy-sync` queue -> worker Lambda (`infra/fanout.ts`), which also notifies APPROVED/PENDING
players (`SESSION_RESCHEDULED`). Design, and why a queue / why standard not FIFO / why the stream
stays in front: `documentation/DATABASE_DESIGN.md`, *Denormalization*. The rule to keep: **the
worker copies the session's current values, never anything carried in the message or the stream
record** -- that is what makes retries, redeliveries and redrives converge. The one narrow
exception is `schedule_version`, a counter bumped by every time/court change and stamped on each
message: the worker uses it only to skip the *notification* of a superseded reschedule (message
version < session version), after the row has been synced. Never use it to decide what to copy.

Three DLQs, each with a CloudWatch alarm (`infra/alerts.ts`), and they are **not** the same kind:
- **`request-copy-sync-dlq`** (SQS): holds the real messages. Fix the cause (the worker's logs name
  the session), then SQS console -> the DLQ -> **Start DLQ redrive**. Safe to repeat. Messages stay
  14 days.
- **`session-schedule-changed-dlq`** and **`request-status-changed-dlq`** (stream failures): hold
  only shard/sequence metadata, not the record, so they can't be redriven. For a schedule failure,
  find the session id in the producer's logs (`.sst/log/lambda/` in dev, CloudWatch when deployed)
  and run `npx sst shell -- pnpm --filter server resync-session <sessionId>` (add `--notify` only if
  no player was told about the move). It syncs every request directly, without the queue, and is
  always safe to run.
- Purge the DLQ message afterwards, or its alarm stays on.

A separate alarm, `request-copy-sync-stuck`, fires when the main queue's oldest message has waited
over 5 minutes (a stuck or throttled worker).

**Pausing the queue poller (dev stages).** An idle queue still costs SQS requests, because Lambda
polls it constantly. `FANOUT_POLLING=off` (command line or `.env`), then restart `sst dev` or
redeploy, disables the trigger (give it a couple of minutes: a poller can still take a message just
after AWS reports Disabled); remove it and redeploy to resume. While paused, reschedules don't
reach join requests, no `SESSION_RESCHEDULED` is sent, `scripts/fanout-lab.sh` can't pass, and the
stuck-queue alarm stays quiet. Turn it back on before the queue's retention runs out, or repair the
session with `resync-session`. Production ignores the variable.

Alert emails: set `ALERT_EMAIL=<address>` when running `sst deploy`; SNS sends a confirmation link
that has to be clicked once. Unset, the alarms still exist but nobody is emailed.

### Site address, courts and production

**`SITE_URL`** (`infra/site.ts`) is the one place that says where the frontend lives; API CORS and the
Cognito callback/logout URLs come from it. Set it like
`ALERT_EMAIL` (command line or the git-ignored `.env` / `.env.<stage>`). Non-production stages always
allow `http://localhost:5173` too; production allows only `SITE_URL`. The first production deploy has
no URL yet: it warns and the site can't call the API, so copy the printed `web` URL into `SITE_URL` and deploy
again.

**Courts are admin-only**, and the admin role doesn't exist yet. `infra/api.ts` therefore doesn't
register `POST /courts` on the `production` stage (404). Real courts come from
`packages/server/seed_data/court.json` (git-ignored; `court.sample.json` shows the format):
`npx sst shell --stage <stage> -- pnpm --filter server seed-courts seed_data/court.json --dry-run`,
then without `--dry-run` (on production, with `--confirm`; the script prints the stage and table
first). Safe to re-run (existing names per district are skipped); there is no delete endpoint. A spec
validates the sample file; the script validates yours before writing. A court in a district that
isn't in the `Area` enum needs the enum, `CITY_AREAS` and the frontend's `areaNames` extended.

**Test sessions (dev stages only):**
`pnpm run seed [--dry-run]` (your personal stage; for another one use
`npx sst shell --stage <stage> -- pnpm --filter server seed-sessions`) adds 10 random
open sessions over today and the next 6 days (Vietnam time), spread over seeded courts and onboarded
users; `--district <Area>` and `--host <userId>` narrow it. It writes through the entity and
repository, so the daily creation limit doesn't apply, and it refuses to run on `production`.

**Jest and `sst`:** the `sst` package is ESM-only and ts-jest emits CommonJS, so any spec whose
imports reach `Resource` would fail to load. `packages/server/src/__mocks__/sst.ts` is a manual mock
Jest applies automatically: every `Resource['<name>']` resolves to
`{ name: 'test-<name>', url: 'https://<name>.test' }`.

### Branches, CI and deploys

Work happens on `dev`; production is released from `main` by pull request. `.github/workflows/ci.yml`
type-checks, tests and builds every push and PR on both. `deploy-production.yml` is manual (button on
`main`). Setup and the first deploy: `documentation/DEPLOYMENT.md`.

The `sst-env.d.ts` files are SST-generated **but committed**: server type checking needs them and CI
has no AWS access to generate them. When `sst dev`/`deploy` changes them (a new resource or link),
commit that together with the infra change.

### Commit convention

Commit messages are enforced by commitlint (husky `commit-msg` hook) using Conventional Commits with a fixed scope enum: `frontend`, `server`, `types`, `infra`, `root` (see `commitlint.config.js`). A commit outside that scope list will be rejected.
