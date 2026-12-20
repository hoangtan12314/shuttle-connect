import { api } from "./api";
import { userPool, userPoolClient } from "./auth";

// Vite reads VITE_* at build/dev time (import.meta.env) -- see
// packages/frontend/src/shared/config/env.ts. `dev.command` makes
// `pnpm run sst:dev` start the actual Vite dev server with these injected,
// instead of SST trying to deploy a static site in dev mode.
export const web = new sst.aws.StaticSite("shuttle-connect-web", {
  path: "packages/frontend",
  build: {
    command: "pnpm run build",
    output: "dist",
  },
  dev: {
    command: "pnpm run dev",
  },
  environment: {
    VITE_API_URL: $interpolate`${api.url}/api/v1`,
    VITE_COGNITO_USER_POOL_ID: userPool.id,
    VITE_COGNITO_CLIENT_ID: userPoolClient.id,
  },
});
