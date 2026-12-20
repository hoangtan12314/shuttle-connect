# Bruno API collection

[Bruno](https://www.usebruno.com/) collection for the Shuttle Connect API. Requests are
plain-text `.bru` files, so they diff and review like code.

**Several routes in here don't exist on the server yet** -- see "What's not implemented
yet" below. Those requests are written against the *planned* contract
(`check-for-the-flow-keen-flask.md`) on purpose, so running the collection doubles as a
checklist: each one starts failing with a connection/404 error and starts passing the
moment the matching endpoint is built correctly.

## Setup

Open the desktop app and point it at this folder (**Open Collection** -> `bruno/`), or use
the CLI:

```bash
npm install -g @usebruno/cli
cd bruno
bru run --env dev
```

## Environments

| Env | Use |
|---|---|
| `local` | `http://localhost:3000` -- the Nest server from `main.ts` (AppModule, all four modules) |
| `dev` | The deployed API Gateway stage. **Copy `environments/dev.example.bru` to `environments/dev.bru` (git-ignored) and paste your URL in first.** |

Get the deployed URL from the `sst dev` / `sst deploy` output (`shuttle-connect-api`).

**The API lives under `/api/v1`.** `baseUrl` in each environment is the **bare host**
(no `/api/v1`). `collection.bru`'s pre-request script derives `apiUrl = baseUrl + "/api/v1"` before
every request, and every request URL is `{{apiUrl}}/...`. So the version lives in one place:
for a future v2 endpoint, use `{{baseUrl}}/api/v2/...` in that one request (or add an `apiUrlV2`
next to `apiUrl`). Don't put `/api/v1` into the environment files. A request that still uses
`{{baseUrl}}/sessions` hits an unversioned path, which API Gateway now answers with 404.

For `local`, note the DynamoDB and Cognito providers resolve `Resource[...]`, so a bare
`pnpm run dev:server` crashes at boot. Run it with SST bindings:

```bash
npx sst shell -- pnpm run dev:server
```

## Authentication -- two users

`AuthGuard` is live in all four Lambdas (session, court, request, user). Everything except
the public GET routes (`GET /api/v1/sessions`, `GET /api/v1/sessions/:id`, `GET /api/v1/courts/:id`) needs
a valid Cognito ID token.

This collection uses **two** test users, because once D4 (`CannotJoinOwnSessionError`) is
built, a host can no longer join their own session -- every "someone joins a session"
request needs a *different* person than whoever hosted it:

| User | Role | Token variable | How requests use it |
|---|---|---|---|
| `test@example.com` ("the host") | creates courts, sessions; approves/rejects requests | `{{idToken}}` | the collection's **default** -- `auth: inherit` resolves to this |
| `player@example.com` ("the player") | joins sessions, views their own bookings | `{{idToken2}}` | set explicitly with `auth: bearer` + `auth:bearer { token: {{idToken2}} }` on each request that needs it |

### One-time setup

1. Create **both** test users in the deployed pool (`name` is required -- it's a required
   Cognito attribute):
   ```bash
   aws cognito-idp admin-create-user --user-pool-id <userPoolId> --username test@example.com \
     --user-attributes Name=email,Value=test@example.com Name=email_verified,Value=true \
                        Name=name,Value="Host user 1" \
     --message-action SUPPRESS
   aws cognito-idp admin-set-user-password --user-pool-id <userPoolId> \
     --username test@example.com --password 'Test1234!' --permanent

   aws cognito-idp admin-create-user --user-pool-id <userPoolId> --username player@example.com \
     --user-attributes Name=email,Value=player@example.com Name=email_verified,Value=true \
                        Name=name,Value="Player user 1" \
     --message-action SUPPRESS
   aws cognito-idp admin-set-user-password --user-pool-id <userPoolId> \
     --username player@example.com --password 'Test1234!' --permanent
   ```
   Get `userPoolId` from the `sst dev`/`sst deploy` output.
2. Copy `environments/dev.example.bru` to `environments/dev.bru`, then fill in `baseUrl`,
   `cognitoClientId`, `testEmail`, `testEmail2` and `awsRegion`. Bruno saves ids and tokens into this
   file as you run requests, which is why it isn't tracked.
3. Create `bruno/.env` (git-ignored) with `TEST_PASSWORD=Test1234!` -- one password for
   both users, see the file already there for the exact format. The password never enters
   a committed `.bru` file.

### Every run

Run **Auth / Login** and **Auth / Login as Player** first (or `bru run` picks both up
automatically -- `seq: 0`, before every other folder). They log in directly against
Cognito's public `InitiateAuth` API and save `idToken`/`idToken2` (and `accessToken`, used
only by one negative test) as environment variables.

**ID tokens last 1 hour.** If protected requests start failing with an unexpected 401,
re-run both Logins.

`USER_PASSWORD_AUTH` (what Login uses) is only enabled on non-production stages --
see `explicitAuthFlows` in `infra/auth.ts`.

## The flow

Folders run in dependency order:

```
Auth            ->  Login, Login as Player     sets {{idToken}}, {{idToken2}}
Courts          ->  Create Court               sets {{courtId}}
Sessions        ->  Create Session             needs {{courtId}}; sets {{sessionId}}, {{userId}}
Requests        ->  Create Request (player)    needs {{sessionId}}; sets {{playerId}}
Host Decisions  ->  Approve -> Undo Approval -> Reject -> Undo Rejection (host),
                    with a not-host/still-pending negative case after each undo, then
                    Approve again -> Withdraw (from APPROVED, checks the slot is given
                    back) -> Withdraw again (409) -> rejoin (429, cooldown) -- see below
User            ->  Get Profile -> Update Profile -> Complete Onboarding
                    (missing level -> 400 first, then the happy path)   the host's own profile
Withdraw Cutoff ->  two of its own soon-starting sessions (own env vars, doesn't touch
                    {{sessionId}}/{{playerId}}): session A's PENDING withdraw inside the
                    cutoff still succeeds; session B's APPROVED withdraw inside the
                    cutoff 409s -- two sessions, not one, so neither needs a rejoin the
                    10-minute cooldown would otherwise block
Notifications   ->  List (host) and List (player), after a ~3s stream delay, then
                    Mark read -> List again (confirms lastReadAt persists)
```

**Complete Onboarding marks the *host* test account as onboarded** (with the same name/level
the other User requests use). After a full run, the host skips the web app's first-login
onboarding screen. To try that screen in the browser, sign in as the **player**
(`player@example.com`), which these requests never onboard.

`Host Decisions` runs one request through every decision state in sequence: `PENDING` ->
`APPROVED` (**Approve Request**) -> back to `PENDING` (**Undo Approval**, checks the slot
is given back) -> `REJECTED` (**Reject Request**) -> back to `PENDING` (**Undo Rejection**).
**Undo Decision - not host** and **Undo Decision - still pending** are negative cases
slotted into that chain, not separate setup.

The same folder then continues into withdraw + the join/withdraw rate limit, still
against the same shared `{{sessionId}}`/`{{playerId}}`: **Approve Request (for withdraw
test)** re-approves the request (it's back to `PENDING` after **Undo Rejection**) so
**Withdraw Request - approved** can exercise the slot-giveback path (`wasApproved: true`,
`withdrawRequest`'s shape mirrors `revertApproval`'s); **Get Session After Withdraw**
confirms the slot actually came back; **Withdraw Request - not withdrawable** checks
withdrawing the now-`WITHDRAWN` request again 409s; **Create Request - rejoin inside
cooldown** then tries to rejoin immediately and gets 429 `REJOIN_COOLDOWN` --
`Request.assertCanRejoin` blocks it before `create()`'s repository-level duplicate check
(which would otherwise allow overwriting a `WITHDRAWN` row) is ever reached. The 3-join
cap needs a 20+ minute real wait to exercise, so it's covered by `Request.assertCanRejoin`'s
jest spec instead (`packages/server/src/domain/request/request.entity.spec.ts`), not here.

`Withdraw Cutoff` exercises the 6h late-withdrawal protection: **Create Session - starts
soon** makes a session 2h out (inside the cutoff, unlike the shared `{{sessionId}}` which
starts "tomorrow") and **Join Soon Session** requests it; **Withdraw - pending inside
cutoff** confirms a `PENDING` withdraw is still allowed at any time (the host never held
that slot) -- on its *own* session, since withdrawing starts that session's 10-minute
rejoin cooldown and nothing here needs to rejoin it. **Create Session - starts soon
(session B)** / **Join Soon Session (session B)** / **Approve Soon Request** get a
*second*, separate soon-starting session to an `APPROVED` state (no withdraw involved, so
no cooldown to dodge); **Withdraw - inside cutoff** then 409s with
`WITHDRAWAL_WINDOW_CLOSED` on that session.

`Notifications` exercises the request-lifecycle notifications (join/rejoin, approve,
reject, withdraw -- `request-status-changed`, `infra/notification.ts`'s DynamoDB Streams
subscriber) and the delete-on-undo behavior. **List (host) - after lifecycle events**
waits ~3s for the async stream delivery, then asserts the host has a `REQUEST_CREATED`
notification (from the original join) and a `REQUEST_WITHDRAWN` one (`wasApproved: true`)
for the shared session. **List (player) - after lifecycle events** asserts the player has
*no* `REQUEST_REJECTED` notice for it (the undo in **Host Decisions** deleted it) and
*exactly one* `REQUEST_APPROVED` notice (the first approval's notice was also deleted by
its own undo -- only the second approval's notice survives). **Mark read** sets the read
watermark (`notifications_read_at`, one `UpdateCommand`, not one write per notification);
**Get lastReadAt - persists** confirms a follow-up read sees the same value.

## What's not implemented yet

**(2026-10-18: this section was badly stale -- every route it used to list here
(`GET /sessions?city=&district=`, `GET /sessions/mine`, `GET /courts?city=&district=`,
the `POST /requests` duplicate/own-session checks, `GET /requests/mine`, both user profile
routes, and all of `Host Decisions`) is implemented and its matching `.bru` request's
`docs` block already describes the real behavior, not a planned one. Corrected while adding
the Undo requests below, since several of those `docs` blocks still read "Implemented,
blocked by the same `SessionModule` DI gap..." -- that gap is also fixed; the requests
pass as written, the leftover wording is just undone doc cleanup, not a live bug.)**

**(2026-10-23: Phase 3.5 -- withdrawing a join request -- is now implemented and covered
above; removed from the unimplemented list below.)**

Still actually unimplemented, per the plan (`warm-scribbling-parnas.md`'s backend
follow-ups): editing or cancelling a session, server-side list filters, and `homeArea` on
the user profile. No `.bru` requests exist for these yet since there's no route to point
them at.

`GSI1`/`GSI2` are already populated correctly by every create (index redesign).

## What the already-working negative cases pin down

| Request | Asserts |
|---|---|
| `Auth / No token`, `Malformed token`, `Wrong scheme` | 401 `UNAUTHORIZED` -- different rejection paths inside `AuthGuard` (missing header, bad JWT, non-Bearer scheme) |
| `Auth / Access token instead of ID token` | 401 -- the verifier's `tokenUse: 'id'` actually rejects access tokens |
| `Sessions / Create Session - no token`, `Requests / Create Request - no token`, `Host Decisions / Withdraw Request - no token` | 401 -- catches a feature module silently losing `imports: [AuthModule]`, which would otherwise return 201/200 with nothing else noticing |
| `Create Court - invalid city+district` | 400 `INVALID_CITY_DISTRICT` -- a bad pair can't persist an unreachable `location` partition |
| `Get Court by Id - not found` | 404 `ENTITY_NOT_FOUND` |
| `Create Request - unknown session` | 404 before the request repository is touched |
| `Sessions / Create Session - too long` | 400 `SESSION_TOO_LONG` -- `Session.validateTimeSlot` enforces the shared 6-hour `MAX_SESSION_HOURS` |
| `User / Complete Onboarding - missing level` | 400 `REQUEST_VALIDATION_FAILED` -- unlike `PATCH /users/me`, onboarding requires `skillLevel` (`fullName` is optional); runs before the happy path so a rejected call provably doesn't set `onboarded_at` |
| `Host Decisions / Withdraw Request - not withdrawable` | 409 `REQUEST_NOT_WITHDRAWABLE` -- withdrawing an already-`WITHDRAWN` request is rejected before the repository is touched |
| `Withdraw Cutoff / Withdraw - inside cutoff` | 409 `WITHDRAWAL_WINDOW_CLOSED` -- an `APPROVED` request can't be withdrawn within 6h of session start; `Withdraw - pending inside cutoff` is the control case proving `PENDING` still can |
| `Host Decisions / Create Request - rejoin inside cooldown` | 429 `REJOIN_COOLDOWN` -- a rejoin within `REJOIN_COOLDOWN_MINUTES` of withdrawing is blocked before `create()`'s repository-level duplicate check is ever reached |
| `Notifications / List - no token` | 401 -- catches `NotificationModule` silently losing `imports: [AuthModule]` |

## Response envelope

Success is wrapped by `ResponseTransformInterceptor`, errors shaped by
`GlobalExceptionFilter`:

```json
{ "success": true,  "data": { } }
{ "success": false, "error": { "code": "...", "statusCode": 400, "message": "..." } }
```
