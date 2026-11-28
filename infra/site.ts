// Where the frontend lives, as the browser sees it. Cognito (callback and logout URLs), API CORS and
// the frontend's redirect URI all have to agree on this, so it is decided here once.
//
// It comes from the deploy-time environment (`SITE_URL=https://... sst deploy`, or the git-ignored
// .env / .env.<stage>), not from `web.url`: the site already depends on the API and the Cognito
// client for its VITE_* values, so reading its URL back into them would be a dependency cycle.
const LOCAL_SITE = "http://localhost:5173";
// Reserved TLD, can never resolve: satisfies Cognito's "at least one callback URL" without opening
// anything up.
const NOT_SET = "https://site-url-not-set.invalid";

const configured = process.env.SITE_URL?.replace(/\/+$/, "") || undefined;
const isProduction = $app.stage === "production";

if (isProduction && !configured) {
  // Expected exactly once: the CloudFront URL only exists after the first deploy.
  console.warn(
    "SITE_URL is not set: login and API calls from the deployed site will NOT work. " +
      "Set SITE_URL to the `web` URL this deploy prints, then deploy again.",
  );
}

// Production trusts only the real site. Every other stage also allows the local Vite server.
export const siteOrigins: string[] = isProduction
  ? [configured ?? NOT_SET]
  : [...new Set([LOCAL_SITE, ...(configured ? [configured] : [])])];

// The origin the frontend being built should send Cognito back to. `sst dev` always runs Vite
// locally, whatever SITE_URL says.
export const frontendOrigin: string = $dev
  ? LOCAL_SITE
  : (configured ?? (isProduction ? NOT_SET : LOCAL_SITE));
