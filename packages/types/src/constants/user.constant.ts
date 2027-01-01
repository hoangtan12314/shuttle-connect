import type { RateLimitRule } from "./session.constant";

// Shared with both the frontend's onboarding/profile forms (client-side guard/UX) and the
// server's User domain entity (the actual enforced rule) -- same reasoning as MAX_SESSION_HOURS.
// Not to be confused with court's own, separately-scoped name-length bounds (domain/court).
export const MIN_FULL_NAME_LENGTH = 1;
export const MAX_FULL_NAME_LENGTH = 50;

// How often one email's unfinished sign-up may be discarded and started again. The endpoint is
// public, so this bounds someone repeatedly killing another person's pending sign-up.
export const DISCARD_SIGN_UP_LIMIT: RateLimitRule = { limit: 3, windowSeconds: 60 * 60 };
