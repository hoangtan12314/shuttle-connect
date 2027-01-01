import { sessionFunction, courtFunction, requestFunction, userFunction, authFunction } from "./function";
import { siteOrigins } from "./site";

// One path for both the route registration and its routeSettings entry, so the throttle can't
// silently stop applying because the two strings drifted apart. Route keys include the /api/v1
// prefix that v1() adds. A specific route like this one takes precedence over the catch-all
// PATCH /sessions/{proxy+} below for this exact path, so cover uploads get their own throttle
// without pulling withdraw/decide-request (which also go through that catch-all) into it.
const COVER_PATH = "/sessions/{id}/cover";
const DISCARD_SIGN_UP_PATH = "/auth/discard-unfinished-sign-up";

export const api = new sst.aws.ApiGatewayV2("shuttle-connect-api", {
  cors: {
    allowMethods: ["*"],
    allowOrigins: siteOrigins,
  },
  transform: {
    // A global circuit breaker, not per-user fairness (HTTP APIs can't attach WAF directly for
    // that -- see the plan's "Not doing" section). Shared by every caller, so set generously:
    // its job is to stop a runaway client/script, not to divide capacity. A plain object here
    // shallow-merges onto SST's own stage defaults (apiId/autoDeploy/accessLogSettings), so this
    // only adds defaultRouteSettings without disturbing those.
    stage: {
      defaultRouteSettings: {
        throttlingRateLimit: 50,
        throttlingBurstLimit: 100,
      },
      // An entry for a route that doesn't exist yet fails with "Unable to find Route by key": the Stage
      // (routeSettings included) is updated before the api.route() calls below have created anything.
      // That hits a NEW stage, and any deploy that adds a route together with its entry. SST can then
      // record the entry as applied although AWS rejected it, so redeploying never retries. Deploy the
      // route first and add its entry in a second deploy (documentation/DEPLOYMENT.md).
      //
      // TODO second deploy, once POST /api/v1/auth/discard-unfinished-sign-up exists on every stage: it
      // is public and can delete (unfinished) accounts, so give it `POST /api/v1${DISCARD_SIGN_UP_PATH}`
      // at rate 2, burst 5. The per-email limit covers one victim; this covers a flood of many emails.
      //
      // Its own, much tighter throttle for cover uploads. The per-user limit in the app
      // (RateLimiter, 20/hour) can't help here: it runs inside the Lambda, after API Gateway, so a
      // flood still spends this throttle first. Giving the route its own small budget means a
      // flood of upload requests can only slow cover uploads, never browsing or joining.
      // Real use is a handful per host per hour, so 5/s app-wide is far above normal.
      routeSettings: [
        {
          routeKey: `PATCH /api/v1${COVER_PATH}`,
          throttlingRateLimit: 5,
          throttlingBurstLimit: 10,
        },
      ],
    },
  },
});

// Explicit methods (not ANY) on purpose: an ANY/{proxy+} route also matches OPTIONS, which
// stops API Gateway's automatic CORS preflight handling and forwards the preflight straight to
// the Lambda (and, for protected routes, the AuthGuard) instead -- see CLAUDE.md's CORS note.
type Method = "GET" | "POST" | "PATCH";
const v1 = (method: Method, path: string, fn: sst.aws.Function) =>
  api.route(`${method} /api/v1${path}`, fn.arn);

v1("GET", "/sessions", sessionFunction);
v1("POST", "/sessions", sessionFunction);
v1("GET", "/sessions/{proxy+}", sessionFunction);
// The exact path, not folded into the PATCH /sessions/{proxy+} catch-all below: the route-level
// throttle above targets this one endpoint, and withdraw/decide-request shouldn't share (or
// dilute) that budget.
v1("PATCH", COVER_PATH, sessionFunction);
v1("PATCH", "/sessions/{proxy+}", sessionFunction);
v1("GET", "/courts", courtFunction);
// Courts are admin-only, and there is no admin role yet (a later milestone). Until then production has
// no way in at all -- API Gateway answers 404 -- and courts come from `seed-courts`. When the admin
// guard exists, register this everywhere again.
if ($app.stage !== "production") v1("POST", "/courts", courtFunction);
v1("GET", "/courts/{proxy+}", courtFunction);
v1("POST", "/requests", requestFunction);
v1("GET", "/requests/{proxy+}", requestFunction);
v1("POST", DISCARD_SIGN_UP_PATH, authFunction);
v1("GET", "/users/{proxy+}", userFunction);
v1("PATCH", "/users/{proxy+}", userFunction);
