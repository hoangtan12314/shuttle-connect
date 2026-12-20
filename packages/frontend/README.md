# Shuttle Connect — frontend

React 19 + Vite, organized with **Feature-Sliced Design (FSD)**. Backend API contract:
`@shuttle-connect/types` (`packages/types/src`).

## Status

Every route and slice is implemented, except `entities/user/ui/UserAvatar.tsx`, which nothing renders
yet. `pnpm run build` passes; the linters have known findings (see *Known rough edges*). Automated
tests are only starting: `pnpm run test` covers the sign-in helpers, the API client's token and
marking notifications as read.

## Architecture: Feature-Sliced Design

```
app/        composition root: providers, router, global styles
pages/      one slice per screen (pages/<name>/ui/<Name>Page.tsx + index.ts)
widgets/    large page sections combining an entity + a feature
features/   one user action per slice (join-session, decide-request, create-session, ...)
entities/   one domain noun per slice: model + read queries + display UI
shared/     no business knowledge: shadcn/ui, api client, env config
```

**Import rule** (checked by `pnpm run lint:fsd`, i.e. `steiger`): a layer may only import from the
layers below it. `entities/` never imports from `features/`; `shared/` never imports from anything.
Each slice exposes only its `index.ts` — import `@/entities/session`, never
`@/entities/session/ui/SessionCard`.

Maps onto the backend's Clean Architecture:

| Backend | Frontend |
|---|---|
| `domain/` entities | `entities/` |
| `application/` use cases | `features/` |
| `controller/` | `pages/` + `app/routes/` |
| `infrastructure/` | `shared/api`, `app/providers` |

`steiger` is zero-config (recognizes these folder names directly — no `steiger.config.ts`). A
fresh scaffold reports "insignificant slice" warnings for every slice nothing imports yet; these
resolve on their own as slices get wired together, don't chase them to zero artificially. One
accepted nitpick: `app/providers` isn't a canonical segment name (`ui`/`api`/`model`), which is the
normal FSD exception for cross-cutting app setup.

## Stack

| Concern | Choice |
|---|---|
| UI | shadcn/ui (`src/shared/ui`, regenerate via `npx shadcn@latest add <component>`) on Tailwind v4 |
| Routing | TanStack Router, file-based (`src/app/routes`), type-safe search params |
| Server state | TanStack Query — all API data goes through this, never raw `useEffect` fetches |
| Client state | Zustand — only for genuinely client-global state; most state is Query or local `useState` |
| Auth | Our own sign-in pages calling Cognito through `aws-amplify/auth`; sends the **ID token** as Bearer |
| Forms | React Hook Form + Zod |
| Testing | Vitest + React Testing Library + MSW (unit/component), Playwright (e2e) |

## Commands

```bash
pnpm run dev          # vite — needs a .env.local with VITE_API_URL etc. if not run via sst:dev
pnpm run build         # tsc -b && vite build
pnpm run lint          # eslint . — code quality
pnpm run lint:fsd      # steiger ./src — FSD architecture boundaries (separate from lint on purpose)
pnpm run test          # vitest run
pnpm run test:e2e      # playwright test — needs the real API (pnpm run sst:dev) and the two Bruno test users
pnpm run format        # prettier --write .
```

From the repo root, `pnpm run sst:dev` starts the real backend + this frontend together, with
`VITE_API_URL`/`VITE_COGNITO_*` injected automatically (`infra/web.ts`).

## Known rough edges

- shadcn's registry now publishes `cn` and `radix-ui` as real npm packages instead of generating a
  local `lib/utils.ts` — don't go looking for one.
- MSW 3.x renamed `onUnhandledRequest` → `onUnhandledFrame` (already correct in
  `src/test/setup.ts`, worth knowing if a guide/example online still shows the old name).
- `pnpm run lint` has one known `react-refresh/only-export-components` error in
  `app/routes/__root.tsx` (the file exports both `Route` and its layout component).
- `pnpm run lint:fsd` reports "insignificant slice" findings for slices with a single consumer, and one
  about the `app/providers` segment name.
