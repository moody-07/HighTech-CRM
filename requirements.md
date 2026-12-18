# Slate CRM - Product Requirements

## Product Goal

Deliver **Slate**, a neutral, database-backed, extensible CRM template that works out of the box for daily relationship and pipeline execution while letting workspace owners adapt pipelines, stages, typed custom fields, entity vocabulary, and saved views without modifying code.

## Core Requirements

1. **Neutral Branding & Dual Theme**
   - Branded neutrally as **Slate** with no industry lock-in.
   - Supports both Light and Dark themes with persistent toggle.
   - Immediately usable with realistic pre-seeded sample data (idempotent one-time seed that preserves subsequent user edits).

2. **Three Core Objects + Dynamic Custom Fields**
   - **Contacts**: Name (minimal required field), email, phone, title, status, linked company, last-contacted timestamp, and typed custom fields.
   - **Companies**: Name, domain, industry, size, location, website, notes, custom fields, and live rollups of linked contacts and open pipeline value.
   - **Deals (Opportunities)**: Title, pipeline, stage, value, currency, expected close date, owner, linked company, primary contact, multi-contact deal roles (`deal_contacts`), next step + due date, stale detection, and custom fields.
   - **Custom Field Definitions**: Create, edit, and delete typed attributes (`text`, `number`, `currency`, `select`, `multiselect`, `date`, `url`, `checkbox`) for Contacts, Companies, or Deals, toggle table column visibility, and edit values inline on every record.

3. **Multi-Pipeline & Database-Driven Stages**
   - Manage multiple pipelines (e.g., *New Business*, *Partnerships*) with ordered stages, color tokens, win probabilities, and semantic statuses (`open`, `won`, `lost`).
   - Reorder, rename, add, or remove stages in Settings; Board, Table, and Overview metrics reflect changes immediately.

4. **Shared View Engine + Saved Views**
   - **Board (Kanban)** view for Deals with drag-and-drop stage movement, stage totals, weighted value, and stale indicators.
   - **Table (List)** view across Deals, Contacts, and Companies with search, filters (stage, status, stale-only), sorting, and toggleable columns including custom fields.
   - **Saved Views**: Save and delete filtered/sorted views pinned to the sidebar for one-click access.

5. **Polymorphic Activity Timeline & Next-Step Tasks**
   - Unified chronological timeline on every Contact, Company, and Deal supporting Notes, Calls, Meetings, Emails, and automatic stage-change entries.
   - Tasks queue grouped by Overdue, Due Today, Upcoming, and Completed, attachable to any record, with instant completion toggling.

6. **Overview Dashboard & Global Command Bar**
   - Focused daily metrics: open pipeline value, weighted forecast, win rate, and stale deals needing attention, plus Today/Overdue tasks and recent activity.
   - Global `Cmd+K` / `Ctrl+K` command bar to search across Contacts, Companies, Deals, Saved Views, and trigger quick-create actions.

7. **Extension Seams**
   - **CSV Import & Export** with column-to-field mapping (supporting both core and custom fields).
   - **Workspace Vocabulary & Vertical Presets** (*B2B Sales*, *Client Agency*, *Investor Fundraising*, *Recruiting*) with confirmation before switching presets, plus manual editing of entity labels, currency, and stale threshold.
   - **Domain Event Log** recording structured mutation events (`deal.stage_changed`, `contact.created`, `schema.field_added`, etc.) ready for future webhooks or automations.

8. **Workspace Access & Public Preview Safety**
   - Anonymous visitors can browse the full workspace read-only (Overview, Deals Board/Table, Contacts, Companies, Tasks, Schema & Settings, search, saved views, and CSV export) with zero login wall.
   - All write, delete, preset-reset, and CSV-import mutations require signing in as the workspace owner via Manus OAuth (`adminProcedure`), protecting the shared live preview database while giving remixers full ownership of their copied workspace.
