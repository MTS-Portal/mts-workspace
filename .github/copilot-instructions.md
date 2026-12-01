# Manage Tech Service repository instructions

## Environment and commands

- Use Node 22. Install and start with:
  ```bash
  npm install
  cp sample.env .env
  npm run dev
  ```
- The app must listen on `0.0.0.0:8080`. Start it through `npm run dev`; never invoke Vite directly. The wrapper in `scripts/with-app-env.mjs` merges `.grok/app-env.json` and keeps `VITE_AUTH_ENABLED` consistent with the build.
- Build and database work:
  - `npm run typecheck`
  - `npm run build`
  - `npm run db:migrate`
  - `npm run lint`
  - `npm run format`
  - `npm run check:auth` (requires the live dev server)
- Tests:
  - Full suite: `npm test`
  - Single script test: `node --test scripts/brand-check.test.mjs`
  - Single TypeScript test: `node --experimental-strip-types --test src/lib/portal/security.test.ts`
- `npm test` explicitly enumerates TypeScript tests. When adding `src/**/*.test.ts`, add it to `package.json` and `.github/workflows/main.yml` so both local and CI runs include it.
- Browser QA: `node scripts/browser-smoke.mjs http://127.0.0.1:8080/`. It captures desktop and mobile screenshots and writes a verdict JSON. Exit 2 indicates console/page errors.
- CI uses Node 22 and runs typecheck plus a shorter TypeScript test subset; it does not run build or lint.
- `npm run lint` has many pre-existing violations, and `npm run format` has no `.prettierignore`. Check only your diff and format touched files rather than the whole repository.

## Architecture

- TanStack Start, Vite, React 19, and Tailwind v4. File routes live under `src/routes/`; `src/routeTree.gen.ts` is generated and must not be edited.
- Canonical application routes are under `/production/**`:
  - `/production/signin` is the public sign-in entry.
  - `/production/admin-portal/**` is the staff desk.
  - `/production/user-portal/**` is the customer portal.
  - `src/routes/store/$slug/**` is the public storefront.
- Most production route files are thin wrappers. Implement staff pages in `src/routes/_app/**` and customer pages in `src/routes/portal/**`, unless a production file owns a distinct implementation such as checkout or product detail.
- `src/routes/__root.tsx` and `src/lib/portal/paths.ts` perform legacy and store-path rewrites. Public redirects are centralized in `src/lib/portal/redirects.ts`; `/`, `/login`, `/portal/login`, `/portal/register`, and `/production/sign-in` resolve to `/production/signin`.
- Server state and integrations live outside route components:
  - `src/lib/portal/**` contains portal server functions, Zendesk, payment, commerce, scheduling, procurement, and permission logic.
  - `src/lib/auth/**` contains auth and session logic.
  - `src/routes/api/**` contains HTTP API routes.
  - Vendor calls must remain server-side; never put Zendesk, Stripe, Alternative Payments, or auth secrets in browser code.
- TanStack server functions use `createServerFn`, normally with `authMiddleware`. Data access goes through `getSql()` from `src/lib/db.ts`; never trust client-sent identity or ids. The SQL surface supports both parameterized tagged templates and `.query()`.
- Database selection is environment-driven: `DATABASE_URL`, `POSTGRES_URL`, or `POSTGRES_PRISMA_URL` selects Neon/Postgres; none means in-memory PGLite. PGLite migrations live in memory and reset on dev-server restart.
- Zendesk is the support system of record. Stripe and Alternative Payments handle payment capabilities, but Stripe here is mainly for account verification and enabling card payment rather than charging cards.

## Migrations and persistence

- Add forward-only SQL migrations under `migrations/*.sql`; keep the existing filename sequence. PGLite and Neon apply non-recursive top-level migrations only, in one transaction per file, recorded in `_migrations`.
- Never edit an applied migration. Prefer additive, idempotent SQL (`create table if not exists`, `alter table add column if not exists`, `on conflict do nothing`) and correct bad migrations with a new roll-forward migration.
- Do not drop tables or columns, truncate production data, rename roles or tenant identifiers in place, or manually edit `_migrations` in rollback procedures. Unknown financial data stays `NULL`, not `0`.
- `migrations/auth/` is deliberately outside both migration appliers. Keep `migrations/auth/0001_auth.sql` byte-identical to `migrations/0001_auth.sql`.
- Migration rules and rollback details are in `docs/migration-rollback.md`.

## Auth and authorization

- `VITE_AUTH_ENABLED=false` is local-dev only and must never be used for deployment. Real environment variables override `.grok/app-env.json` and values saved in the admin UI.
- Staff roles live in `portal_staff` and include owner, admin, agent, and viewer (with operations and technician roles also used by newer features). Viewer is read-only.
- Customers use separate entitlements and `portal_sessions`; newly signed-in users are customers unless bootstrap-owner or verified Zendesk-email promotion rules apply.
- Portal Studio presentation is only a narrowing layer. The published configuration in `portal_configurations` cannot grant entitlements the account does not have.
- Register every new customer module in `src/lib/portal/modules/registry.ts` and, where applicable, guard it in `src/lib/portal/permissions/resolve.ts`. Direct routes and server functions are fail-closed until workspace access is resolved.
- AI tools must be registered and capability-gated through `src/lib/portal/ai/registry.ts`; server-side enforcement is required even if the client menu hides a tool.
- Never add `src/routes/auth/popup.tsx`. The Vite plugin serves `/auth/popup` from `src/routes/auth/popup.ts`.

## Repository conventions

- Use the `@/*` import alias for `src/*` modules.
- Keep route files thin; put reusable and server logic in `src/lib/**`, and use existing portal modules instead of duplicating role, entitlement, or Zendesk logic.
- Add database schema only through migrations; do not create or alter application tables inline in server functions.
- Preserve legacy route aliases and session-storage rewrite flags when moving or renaming portals.
- Zendesk API credentials come from environment variables or integration settings. Basic-auth calls retry once on `429`; do not expose tokens in errors or browser state.
- Webhook handlers must verify signatures over the raw request body before JSON parsing. Review `docs/zendesk-webhook.md` before changing Zendesk webhook behavior.
- When changing the preview, PWA, or root shell, preserve `public/__grok/`, `scripts/grok-pwa-*`, `vite.config.ts` PWA behavior, `<PreviewHostBridge />`, and the "Created with Grok" pill. Do not add `og:*` or `twitter:card` metadata to `__root.tsx`.
- The preview is platform-wide on `0.0.0.0:8080`; `startup.sh` is the revive contract and should remain idempotent. Use `npm run preview:restart`/`preview:stop` only for built-output QA.
- After UI changes, run browser smoke QA against the live server and inspect both generated screenshots plus the verdict JSON. Required verification also includes `npm run typecheck` and `npm run build`.

## Important references

- `README.md` has setup and product behavior, but `src/**` and the docs below are authoritative where they differ.
- `docs/portal-studio.md` - module registry, entitlements, Portal Studio permissions, and AI capability gates.
- `docs/migration-rollback.md` - migration and rollback policy.
- `docs/zendesk-webhook.md` - webhook verification and payload behavior.
