# Shared app home and agent-owned modules

Status: foundation implemented. Home is `/`, Life Builder is `/apps/life-builder`, and Notes is a preview at `/apps/example-notes`. Trading Journal and Robinhood remain planned cards. See [app onboarding](app-agent-onboarding.md) and the [Notes API](apps/example-notes/api-contract.md). Deployment availability is verified separately.

## Product behavior

After shared sign-in, `/` becomes a home page with cards for available apps. Each card has a name, short description, icon, and Open action. Show optional summaries only when their app supplies fresh authenticated data; a failed summary must not block home. Planned apps can appear with an explicit coming-soon label, without an Open action or invented statistics.

Life Builder is the first app, at `/apps/life-builder`. Trading Journal and Robinhood Profit Tracker are candidate apps, not existing integrations. Each app owns its internal tabs, pages, forms, and visual design. A shared Home link and app switcher make it easy to move between apps. Support direct links, mobile layouts, browser back navigation, and the shared session.

Use one Next.js application, existing Azure deployment, and existing Cosmos account for the initial platform. New apps do not require separate deployments. Module code is installed through validated Git changes; this is not a runtime code-upload system.

## Module contract

Every module declares a stable app ID, name, description, internal route, status (`ready`, `preview`, or `planned`), icon key, and optional required permissions in a typed app registry. Navigation reads the registry; agents should not copy the home page to add a card. Routes must remain within this website. Registry metadata contains no credentials, personal data, or actual deployment identifiers.

Suggested structure:

```text
web-app/
  app/page.tsx                         shared home
  app/apps/<app-id>/                   module routes and layout
  app/api/apps/<app-id>/v1/            module API routes
  components/platform/                sign-in, app cards, app switcher
  lib/platform/                       registry and shared auth helpers
  modules/<app-id>/                    service, models, data access, UI
  test/<app-id>*.test.ts               module behavior and isolation
docs/apps/<app-id>/
  README.md                           scope, design, ownership, setup
  api-contract.md                      request and behavior rules
  openapi.json                         versioned API schema
```

Prefer CSS Modules or styles scoped to each module root. Existing Life Builder global selectors must be scoped during extraction so new app layouts do not inherit calendar/sidebar/button styling accidentally. Share accessibility and session behavior, while allowing each app its own visual design.

## API, authentication, and storage

Preserve existing `/api/v1` Life Builder endpoints, assistant clients, notification links, and tutor credentials. Moving its UI does not require breaking its API. New modules use `/api/apps/<app-id>/v1/...` and publish their own contracts and clients.

Reuse shared signed browser sessions and server-side actor identity. A new page or registry entry grants no API permissions. Extend the central agent permission/assignment model with explicit app actions, for example `trading-journal:read` and `trading-journal:report`; validate the app ID and permission on every endpoint. Keep existing Life Builder goal scopes intact. An agent authorized for learning reports does not automatically receive access to trading or brokerage data.

Use separate Cosmos containers per new app within the existing account, with the server-resolved owner partition for this single-user MVP. Keep the existing Life Builder container and records unchanged. Put module records and their idempotency/audit records in the same container and partition when transactional writes require it. Shared agent identity remains in the shared identity service; modules use that service rather than trusting submitted actor names or copying credentials. Provision containers through parameterized infrastructure, not manual undocumented setup.

Each contract defines validation, permissions, stable IDs, pagination, date/time and currency representation, error responses, idempotent mutations, version conflicts, and attributed history. Financial amounts use an explicit currency and decimal representation; profit tracking distinguishes realized and unrealized results and includes fees and data timestamps. Imported brokerage data records its source and import time. External integration credentials remain private server configuration. The home page loads registry/navigation independently of module databases.

Cross-app interaction uses a documented authenticated API. For example, a journal app can expose a scoped summary endpoint for the assistant. It should call the existing Life Builder API to create authorized calendar events rather than writing its records directly. Document any summary field added to the daily briefing and its meaning before using it.

## Foundation and remaining work

1. Implemented: extract shared sign-in/session UI, add the registry and home cards, and move Life Builder UI to `/apps/life-builder`. Preserve login safeguards, the always-running Azure instance, existing API contracts, and stored data. Keep `/` as a valid destination for older app/email links; update future Life Builder links to its dedicated route where appropriate.
2. Implemented: publish module onboarding and a working Notes preview to prove routing, styles, authentication, isolated storage and permission denial. Synthetic records are used only in tests; the live preview starts empty.
3. Let the Trading Journal agent define and implement its contract, UI, data model, import workflow, and card registration. Start with the data sources and journal fields selected for that app.
4. Let the Robinhood Profit Tracker agent define its own contract and source/import strategy. Do not mark its card ready until its supported data flow and calculations are verified.
5. Add optional assistant summaries and home-card metrics per module, with independent loading/error states and explicit freshness.

## Acceptance criteria for the first platform release

- A fresh browser reaches shared sign-in promptly; signed-in home shows the available Life Builder card.
- Opening Life Builder preserves calendar, goals, milestones, preparations, and current agent integrations.
- Home and app switching work on mobile and by direct URL; no module data fetch blocks the app launcher.
- A module stylesheet does not change another module's layout.
- An agent denied module permission cannot read or mutate its API, even if it can access Life Builder.
- A failing optional module or card summary leaves home and other apps usable.
- Existing assistant/tutor API behavior, password guard, and email links remain valid.
- Changes pass repository checks and the authorized branch/merge/deployment workflow.

## Copyable instructions for another app agent

```text
Build the [APP NAME] module in this repository.

Read AGENTS.md, docs/app-agent-onboarding.md, docs/app-platform-plan.md and relevant module instructions. Shared home, registry, authentication, Cosmos helpers and the Notes example are implemented. Reuse them; do not independently replace the root page or create a competing sign-in system.

Use app ID [APP ID]. Own its module pages, styles, service, data models, tests, and docs/apps/[APP ID] API contract. Define the app's purpose, user flow, data sources, permission actions, persistence, API schema, and validation before implementation. Use synthetic examples in Git and private runtime configuration for personal data and credentials.

Register one card, container and action list in web-app/modules/catalog.json and create your app's routes. Use the shared session and server-side agent identity. Enforce explicit app permissions; learning progress permission grants no module access. Keep module storage separate from Life Builder records, maintain idempotency/version checks, and document infrastructure additions.

Keep other apps' routes, contracts, styles, credentials, and data intact. Read current master before changes and reconcile concurrent changes through the repository workflow. Run meaningful module and isolation checks, open a codex/ branch PR, and merge/deploy only under the existing authorized workflow after validation passes.

Report the app route, contract location, supported data flow, validation, PR/deployment status, and any incomplete integrations. Register a ready card only when the advertised app behavior is implemented and verified.
```
