# Slate CRM - Architecture & Design

## Style Exploration

Three distinct visual directions sampled before selecting:

1. **Swiss Precision Workspace** (p = 0.06): High-clarity monochrome neutral surfaces, tabular numerical discipline, crisp 1px hairlines, and a single deep cobalt accent for calm daily utility.
2. **Warm Architectural Ledger** (p = 0.05): Paper-toned canvas with graphite ink, hairline rules, and forest-pine active states built around long-form account notes.
3. **Dark Cockpit Terminal** (p = 0.04): Dense charcoal surfaces, monospace telemetry headers, and high-contrast amber triggers tuned for high-velocity outbound teams.

**Selected Direction:** Swiss Precision Workspace (dual light and dark mode).

## Visual Design System

- **Design Movement**: Swiss Precision Workspace, drawing from modern operational tools where hierarchy comes from typography, spacing, and subtle surface shifts rather than decorative chrome.
- **Core Principles**:
  1. Opinionated defaults on the surface, schema-driven extensibility underneath.
  2. Zero-friction daily loop: capture a record, move a stage, log a next step in seconds.
  3. Tabular precision for every currency figure, win probability, and date.
  4. Calm visual restraint so user data remains the focal point.
- **Color Philosophy**: Near-monochrome Linear-inspired neutral surfaces (`#FFFFFF` light canvas, `#F7F8F9` navigation rail, `#EBEBEF` hairlines; `#0F1012` dark canvas, `#131417` rail, `#22242A` hairlines) eliminate box-in-box noise so user data stands out calmly. Semantic status accents stay minimal (subtle dots and mono counters).
- **Signature Brand Color**: Restrained Linear Indigo (`#5E6AD2` in light mode, `#6E7BF2` in dark mode) for subtle active states and focus rings, paired with monochrome ink primary actions (`bg-foreground text-background`).
- **Layout Paradigm**: Quiet 220px workspace sidebar paired with sticky 48px hairline headers, compact 40px filter strips, open-lane Kanban boards, edge-to-edge hairline tables, and split-pane record detail views (calm main canvas + 320px right properties rail).
- **Signature Elements**:
  1. Segmented clickable stage progress bar at the top of every Deal view.
  2. Inline-editable Custom Fields panel that dynamically adapts to schema changes without page reloads.
  3. Subtle amber stale-deal indicator whenever an open record exceeds the workspace inactivity threshold.
- **Interaction Philosophy**: Direct manipulation first. Drag-and-drop deals between stages, toggle tasks inline, save current filters into reusable views, and press `Cmd+K` / `Ctrl+K` from any route to jump or create.
- **Animation**: Restrained `150-220ms` ease-out transitions on drawer opens, stage transitions, and button press states, respecting `prefers-reduced-motion`.
- **Typography System**: `Inter` (`13px` base, `-0.011em` tracking, medium weight hierarchy) paired with `JetBrains Mono` (`tabular-nums`) for currency values, dates, probabilities, and event payloads.
- **Brand Essence**: A neutral, extensible CRM workspace built for teams that want fast daily execution today and custom workflows tomorrow. Adjectives: *Neutral, Composable, Crisp*.
- **Brand Voice**: Direct, operational, zero hype.
  - Example 1: *"Every open deal has a clear next step."*
  - Example 2: *"Add fields, pipelines, and views without touching code."*
- **Wordmark & Logo**: Three offset geometric slate planes in charcoal and cobalt beside the lowercase/title wordmark **Slate**.

## Technical Architecture

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + Wouter routing + TanStack Query + tRPC client + shadcn/ui primitives + Lucide icons.
- **Backend**: Express 4 + tRPC v11 (`server/routers.ts`) with Zod validation, clean domain service helpers (`server/crmService.ts`), and domain event emission (`domain_events` table).
- **Database**: Managed MySQL via Drizzle ORM (`drizzle/schema.ts`, `server/db.ts`) with idle connection cleanup (`maxIdle < connectionLimit`, 240s timeout).
- **Core Schema**:
  - `workspace_settings`: Workspace name, currency, stale threshold, customizable entity vocabulary, active preset key, and idempotent `seedVersion`.
  - `pipelines` & `pipeline_stages`: Multi-pipeline configuration with ordered stages, colors, probabilities, and semantic statuses (`open`, `won`, `lost`).
  - `custom_field_definitions`: Typed custom attributes (`text`, `number`, `currency`, `select`, `multiselect`, `date`, `url`, `checkbox`) scoped per entity (`contact`, `company`, `deal`).
  - `companies`, `contacts`, `deals`, `deal_contacts`: Core relational spine with JSON `customFields` validated against active definitions and many-to-many deal contact roles.
  - `activities` & `tasks`: Polymorphic timeline entries and follow-up tasks attachable to any contact, company, or deal.
  - `saved_views`: Persisted board/table layout, filter criteria, sort rules, and visible columns (including custom fields).
  - `domain_events`: Structured audit/webhook-ready event stream for record mutations, stage changes, schema updates, and preset switches.
- **Deployment & Serving**: Single container (`Dockerfile`, `pnpm build` -> `dist/index.js` + `dist/public`, health check at `GET /api/health`, port from `PORT` env).


## Current Quote-First Implementation (supersedes the earlier Vite-only frontend description)

- **Frontend:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, and Lucide. The optional catch-all route provides the overview, opportunities, quotations, products, contacts, integrations, and workspace settings inside one responsive shell.
- **Backend:** Node.js + Express 4 + TypeScript; existing OAuth and tRPC CRM APIs remain. New REST routes provide shared quotation workspace state and Power Automate integrations.
- **Persistence:** Additive Drizzle/MySQL table `crm_workspace_state` stores the JSON workspace document and revision. Writes are authenticated and use a revision guard for concurrent changes.
- **Auth and roles:** Existing Manus OAuth/session contract remains. Workspace admin is the site owner or project team admin; Editors/Viewers must be explicitly listed by email and activated. Workspace admin alone may modify the workspace name, members, product catalogue, and document defaults.
- **Quote logic:** `shared/quoteMath.ts` calculates costs, FX conversion, markup, tax, and totals. Quote-level exchange rate and currency make calculations reproducible.
- **Document generation:** SheetJS creates XLSX workbooks; jsPDF creates PDF files. User options control branding, field labels, and visibility.
- **Automation:** Power Automate endpoints accept bearer key requests, apply subject filters server-side, deduplicate on Outlook message ID, and create shared opportunities. API auth uses the server-only secret `POWER_AUTOMATE_API_KEY`.
- **Unconfigured external integrations:** QuickBooks and direct Outlook/Microsoft Graph connections require customer app credentials and tenant authorization. The current preview labels catalogue rows as examples and exposes the Power Automate bridge without claiming an OAuth connection.
- **Serving:** A custom Express server listens on the existing project port and delegates frontend requests to Next.js while retaining API/OAuth routes. Production build is Next.js plus the TypeScript server bundle.
