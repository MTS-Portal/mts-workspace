# Smart support ticket intake

Route: `/production/user-portal/tickets/new`.

This production-only form uses authenticated portal account information, 12 issue categories, device identification when applicable, four business-impact levels, optional attachments, and published Zendesk custom fields. The legacy `/portal/tickets/new` form retains its original UI.

## Deployment

Use the Node version required by the lockfile (Node 22.22+ or compatible newer LTS). Install dependencies with `npm ci`, run `npm run typecheck`, and test with `npm test` and `npm run build:dev`. The project CI also runs `src/lib/portal/smart-ticket.test.ts`. Apply migration `0092_smart_ticket_intake.sql` through the existing migration mechanism before serving the new code. Run against staging before production.

Set the optional numeric group IDs in `sample.env` as server-side environment variables using verified Zendesk group IDs, or configure Zendesk triggers to route on `route_help_desk`, `route_onsite`, `route_security`, `route_onboarding` and `route_purchasing`. Priority is calculated on the server; security issues are at least high and a critical outage is always urgent. Existing MTS routing rules provide deterministic classification suggestions. This change does not invoke an external LLM or automatically assign named technicians.

Uploads accept PNG, JPEG, WebP and PDF (up to 3 files, 3 MiB total), with server-side base64, size and file signature validation. Pending bytes are stored with the ticket and removed after successful native Zendesk synchronization. Ensure database access, retention and backups are appropriate for customer support attachments. Verify request-size limits, group routing, attachment acceptance and the retry worker in staging. The existing portal lists synchronized tickets; pending submissions show a local reference and appear after synchronization.

## Local verification of this archive

- All 48 category/impact combinations passed; invalid inputs and device-field conditions passed.
- TypeScript parser checks passed for all seven changed/new TS and TSX files.
- Direct repository TypeScript unit-test invocation: 61 passed; four test files could not load because dependencies (`@tanstack/react-start`, `jose`, `zod`, `@electric-sql/pglite`) were not installed. The sandbox could not resolve the npm registry; an offline installation also failed.
- Full typecheck, build, browser QA, database migration and live Zendesk operations were not run successfully in the sandbox. No production data or deployment was changed.
- Customer organization is read-only because the existing session supplies only one authorized organization. A multi-facility selector and external LLM classification are not implemented.
