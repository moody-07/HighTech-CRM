# Slate Quote Desk

Private, quote-first CRM workspace adapted from the Slate CRM Marketplace template. The frontend is Next.js App Router, React, TypeScript, and Tailwind CSS. A custom Node.js/Express server preserves the existing Manus OAuth and tRPC APIs while serving Next.js and the CRM REST endpoints. Shared workspace state is stored in managed MySQL through Drizzle.

## Development

- `pnpm dev` starts the custom Express + Next.js development server on `PORT` (default `3000`).
- `pnpm build` runs `next build` and bundles the Node.js server to `dist/index.js`.
- `pnpm start` starts the production Node.js server.
- `pnpm check` runs TypeScript without emitting files.
- `pnpm test` runs the Vitest suite.
- `pnpm db:migrate` applies checked-in Drizzle migrations. Do not apply migrations casually: the managed database is shared between development and production.

The quote-first UI provides Opportunities, Quotations, Products, Contacts, Integrations, and Settings. It includes a quote calculator with per-quotation FX, markup/tax totals, activity timelines, selectable catalog/write-in items, and XLSX/PDF export controls. QuickBooks sample rows are illustrative; they are not synchronized accounting records.

## Workspace API

- `GET /api/crm/state` reads the workspace and current role flags; access requires a signed-in OAuth identity for editing.
- `PUT /api/crm/state` saves a revision-checked workspace document. Active email-based Admin, Editor, and Viewer roles are enforced; editors cannot edit settings, members, or products.
- `GET /api/power-automate/docs` describes the automation API.
- `GET|POST /api/v1/opportunities` lists or creates opportunities.
- `POST /api/power-automate/outlook/opportunities` ingests Outlook messages after configured subject matching and message-ID deduplication.

Power Automate write/list endpoints require `Authorization: Bearer <POWER_AUTOMATE_API_KEY>`. The key is configured as a protected project secret and must never be placed in browser code or committed files. Direct Outlook/Graph and QuickBooks OAuth connections are not included; Power Automate is the Outlook ingestion bridge in this version.

## Database readiness

The additional `crm_workspace_state` table has a generated Drizzle migration at `drizzle/0002_crm_workspace_state.sql`. That migration has not been applied to the shared managed database. Until an isolated database test is performed and the migration is deliberately applied, the CRM API may return demo fallback data rather than durable workspace persistence. Do not enter real customer information until the migration, authentication, and access policy have been reviewed for the target deployment.

## Deploy on Vercel

Use the Next.js project preset and the repository root. The Next.js API route mounts the same Express handlers used by the standalone server.

1. Create a dedicated MySQL database for this deployment, or identify the existing database and confirm its migration history. A database URL must name an existing database. Use your provider's TLS connection settings.
2. Set `DATABASE_URL` and `BETTER_AUTH_SECRET` in the Vercel project environment. Use a separate database for previews. For a custom domain, set `BETTER_AUTH_URL` to its HTTPS origin.
3. From a trusted environment with the target `DATABASE_URL` set, run `pnpm install --frozen-lockfile` and `pnpm db:migrate`. This applies the versioned schema. Redeploy after updating Vercel variables.
4. Check that `GET /api/health` returns JSON, then sign in with an authorized workspace account. Confirm `GET /api/crm/state` returns `persistent: true` and reload a saved test quotation to verify a durable write. Provisioning tables alone does not create a sign-in account.
