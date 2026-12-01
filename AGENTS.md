# Manage Tech Service — agent instructions

Admin portal + public shop for an IT service desk. Staff work Zendesk-driven
tickets, orders, catalog, payments, scheduling, and procurement; customers get
their own portal. Zendesk is the system of record; Stripe and Alternative
Payments handle money. Third-party calls run
server-side (`src/lib/portal/**`, `src/lib/auth/**`, API routes); the browser
never holds a vendor secret.

## Commands

Use Node 22 (CI's version); the TypeScript tests rely on
`--experimental-strip-types`.

- `npm install && cp sample.env .env && npm run dev` → `0.0.0.0:8080`.
- `npm run build` runs `vite build` through `scripts/with-app-env.mjs`, then
  `strip-env-assets`, then `db:migrate` (every Vercel deploy; skips migrations
  when no DB env is exported).
- `npm run typecheck` (clean gate), `npm run lint`, `npm run format`.
- `npm test` runs `node --test 'scripts/**/*.test.mjs'`, then an explicit list
  of `src/lib/**/*.test.ts` via `node --experimental-strip-types --test`. A new
  TS test must be added to `package.json` and `.github/workflows/main.yml` (which
  runs a shorter subset) or it never runs.
- Single test:
  `node --experimental-strip-types --test src/lib/portal/security.test.ts`
  (scripts: `node --test scripts/brand-check.test.mjs`).
- `npm run check:auth` — requires a live dev server; fails when it and the next
  build disagree about `VITE_AUTH_ENABLED`.
- `npm run preview:restart` / `preview:stop` — built output on `127.0.0.1:8081`
  (QA only; never the live preview).
- Browser QA: `node scripts/browser-smoke.mjs http://127.0.0.1:8080/` writes
  desktop + mobile PNGs and a verdict JSON; exit 2 means console/page errors.

## Environment

- Copy `sample.env` → `.env`; never commit it. Real env wins over values saved
  in the admin UI.
- DB: any of `DATABASE_URL`, `POSTGRES_URL`, `POSTGRES_PRISMA_URL` selects Neon;
  unset means the embedded **PGLite** fallback, which is in-memory and resets
  on dev-server restart. `dbSource` in `src/lib/db.ts` reports which backend is
  active; both apply `migrations/*.sql`.
- Migrations prefer the unpooled URL (`DATABASE_URL_UNPOOLED`,
  `POSTGRES_URL_NON_POOLING`); `channel_binding` is stripped because
  node-postgres rejects it.
- `VITE_AUTH_ENABLED` is merged by `scripts/with-app-env.mjs` from
  `.grok/app-env.json` (only `VITE_` keys; real env wins). Default on; `false`
  is local-dev only. Never deploy with auth off.
- Ticket read/write need `ZENDESK_EMAIL` + `ZENDESK_API_TOKEN`. Without a real
  token the portal still signs in, but Zendesk-backed screens come back empty.
- `ZENDESK_END_USER_JWT_*` is the Auth Services signing key for messaging;
  blank means no JWT is issued (`endUserJwtConfigured()` is false).
- Vercel cron calls `/api/jobs/run` hourly; when `CRON_SECRET` is set, callers
  must send `Authorization: Bearer <secret>` (unset means unauthenticated).

## Architecture

- TanStack Start (SSR) + Vite + React 19 + Tailwind v4. File routes in
  `src/routes`; `src/routeTree.gen.ts` is generated — never edit it.
- Canonical routes are `/production/**`: `signin.tsx` is the public entry;
  `user-portal/**` is the customer portal; `admin-portal/**` is staff.
  `src/routes/store/$slug/**` is the public shop. `/`, `/login`, `/portal/login`,
  `/portal/register`, `/production/sign-in` redirect to `/production/signin`
  (`src/lib/portal/redirects.ts`, `vercel.json`). README's older route table
  still lists legacy paths.
- **Most `src/routes/production/**` files are thin re-exports.** The real
  implementations live in `src/routes/portal/**` (customer) and
  `src/routes/_app/**` (staff); edit those, not the production wrapper, unless
  the production file holds its own component (e.g. `user-portal/checkout.tsx`,
  `user-portal/product/$sku.tsx`).
- Legacy paths are per-tab rewrites: `src/routes/__root.tsx` +
  `src/lib/portal/paths.ts` map `/tickets`, `/orders`, etc. to
  `/production/admin-portal/*` after the admin shell sets
  `sessionStorage["mts-production-admin"]`, and `/portal/*` + `/store/<slug>/...`
  to `/production/user-portal/*` after the portal sets
  `mts-production-portal`. Without that flag, legacy/store paths go to
  `/upgrade`.
- Server logic: `src/lib/portal/**` (main server functions in `api.ts`:
  `loadActor`, `resolveDeskRole`, `accessFor`) and `src/lib/auth/**`. Use
  `createServerFn` + `authMiddleware`; customer calls carry the shop token
  (`portal_sessions`). DB access is server-only via `getSql()` from
  `src/lib/db.ts` (tagged-template `sql` or `sql.query`). Never trust
  client-sent ids.
- Auth: `/production/signin` supports local email/password and Google/Microsoft
  via Zendesk's OAuth screen (`/api/zendesk/social` → Zendesk →
  `/api/zendesk/customer/callback`). The Grok auth broker is opt-in only. New
  accounts default to customers; staff roles live in `portal_staff` (owner,
  admin, operations_manager, remote_technician, onsite_technician, agent,
  viewer), customer entitlements in `shop_customers`. A verified email matching
  `ZENDESK_EMAIL` or `BOOTSTRAP_OWNER_EMAIL` is promoted to owner; Zendesk-agent
  auto-provisioning runs only when the user has no `portal_staff` row, so a
  deactivated or downgraded row stays put.
- Portal Studio: the published config (`portal_configurations`) gates which
  modules render and which module-gated portal server functions are allowed.
  Register new customer pages in `src/lib/portal/modules/registry.ts` (`MODULES`
  and `routes`) or `canAccessPath` (`permissions/resolve.ts`) denies them; AI
  tools are gated in `src/lib/portal/ai/registry.ts`. The customer role does
  not get Order, Orders, or Billing by default — change that in Portal Studio,
  not by editing the page. See `docs/portal-studio.md`.
- Migrations are forward-only; one transaction each, recorded in `_migrations`;
  never edit an applied file. Prefer additive/idempotent SQL and roll forward,
  per `docs/migration-rollback.md`. `migrations/auth/0001_auth.sql` is outside
  both appliers and must stay byte-identical to `migrations/0001_auth.sql`.
- Zendesk webhooks: `/api/zendesk/webhook` and `/conversations` verify HMAC over
  the raw body before parsing (`verifyZendeskWebhook`). See
  `docs/zendesk-webhook.md`.

## Gotchas

- Never invoke Vite directly (`npx vite dev`): it bypasses the env wrapper, so
  dev and build can disagree on `VITE_AUTH_ENABLED`. Use the npm scripts.
- `migrations/*.sql` is read **non-recursively**; `migrations/auth/` is
  deliberately outside both appliers. Applied files are keyed by basename.
- Do not add `src/routes/auth/popup.tsx` — the Vite plugin already serves
  `/auth/popup` from `src/routes/auth/popup.ts`, and a React page there renders
  the app inside the popup.
- Deployed to Vercel: no runtime filesystem writes and no dev-only imports in
  server code. `vercel.json` installs with `--omit=dev`, so anything the build
  imports (Vite/Nitro/Tailwind plugins included) must be in `dependencies`.
- `npm run lint` fails on ~500 pre-existing violations, mostly prebuilt
  `public/ergo/*` bundles; `npm run format` reformats those and generated files
  (there is no `.prettierignore`). Check your own diff and format only touched
  files.
- Keep `vite.config.ts`'s contracts: `0.0.0.0:8080` dev, `127.0.0.1:8081`
  preview, Nitro gated to build/preview with `serverDir: "./server"`, and
  `grokPwaPlugin()`; the PWA install page depends on them.
- Do not replace `__root.tsx` wholesale; keep `<PreviewHostBridge />`, the
  favicon link, and the injector-owned meta rules.

## Platform invariants (Grok preview)

- Serve on `0.0.0.0:8080`; that is the only port the preview proxy finds.
- `startup.sh` is the revive contract: keep it, keep it idempotent, start the
  app with `npm run dev`.
- Never delete or rewrite `public/__grok/`, `server/`, `scripts/grok-pwa-*`, the
  PWA injector, or `<PreviewHostBridge />` in `__root.tsx`; never add `og:*` /
  `twitter:card` meta to `__root.tsx` (the injector owns them).
- Never remove or hide the "Created with Grok" pill — that is a project setting,
  not a code change.

## Execution loop (platform preview, condensed to the steps that bite)

5. Keep the preview up: `sh startup.sh` is idempotent and only starts what is
   down; the app must listen on `0.0.0.0:8080`.
6. **Brand-asset pass — a subagent, never waited for.** Custom-card apps
   dispatch the `og` skill's brand pass as a subagent and never wait for it: no
   `wait_tasks`, and never `get_task_output` on the brand task — reading a
   task's output consumes it, and a consumed task sends no completion
   notification, so the card's result, failure included, would reach nobody.
   While it runs it keeps `/workspace/.grok/og-pending` fresh (stale after 10
   minutes), so a missing-card warning mid-task is no cue to redo its work.
7. Verify the rendered app on desktop and mobile before calling it done.

## Verify before done

- `npm run typecheck` is a clean gate; `npm run build` validates the bundle.
  `db:migrate` reads exported env only (Vercel supplies it) — locally use
  `node --env-file=.env scripts/migrate.mjs` or it skips.
- `npm test` exits 1 on 13 template tests this customized app outgrew:
  share-card/OG in `grok-pwa-plugin.test.mjs`; auth-off assumptions in
  `with-app-env.test.mjs` / `check-auth-invariant.test.mjs`; and
  `migration-plan.test.mjs` expecting an empty `migrations/`. Compare against a
  pre-change run instead of chasing those. CI runs only typecheck + a shorter
  TS test subset — it does not run build or lint.
- After UI changes, run `node scripts/browser-smoke.mjs` against the dev server
  and read both screenshots it writes (desktop + mobile); visible content and a
  clean console are both required.

## References

- `docs/portal-studio.md` — module registry, Portal Studio, permission model.
- `docs/migration-rollback.md` — migration and rollback rules.
- `docs/zendesk-webhook.md` — webhook signing and body formats.
- `.grok/references/browser-qa.md` — interactive QA and built-output preview.
- `README.md`'s route table and `docs/zendesk-integration.md`'s Conversations
  claim lag the code; verify against `src/`.
