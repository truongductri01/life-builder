# Adding an app to the workspace

The platform uses one Next.js deployment, browser session, agent identity service, and Cosmos SDK client. Each app owns its pages, contract, service, and container. Read AGENTS.md first.

## Reusable layers

| Layer | Source | Responsibility |
| --- | --- | --- |
| Manifest | web-app/modules/catalog.json | Card, route, status, container, app actions |
| UI shell | components/platform/ | Shared sign-in, Home link and app navigation |
| Cosmos SDK | lib/platform/cosmos.ts | One server-side SDK client/credential per process |
| Store | lib/store.ts | Per-app storage, owner-partition reads, transactional batches |
| API wrapper | lib/platform/module-api.ts | Actor authentication, app permission check, safe errors |
| Commands | lib/platform/commands.ts | Transactional idempotency and attributed audit records |
| HTTP helpers | lib/platform/http.ts | JSON input, responses and error handling |
| App service | modules/<app-id>/ | Business rules, validation, queries and writes |
| Next routes | app/api/apps/<app-id>/v1/ | Thin mapping of methods/actions to service handlers |
| Infrastructure | infra/modules.bicep | Manifest-based Cosmos container provisioning |

Life Builder keeps `/api/v1`, its `records` container, and existing assistant/tutor clients. Its UI is `/apps/life-builder`. The Notes preview demonstrates `/apps/example-notes` and `/api/apps/example-notes/v1/entries` with a separate container.

## Add a module

1. Register a unique app in `web-app/modules/catalog.json`. Use a kebab-case ID/container and `/apps/<app-id>` route. Declare only actions prefixed by that ID. Planned apps have no Open action and cannot resolve module APIs/storage. Preview apps are usable and clearly labeled; ready means advertised behavior is verified.
2. Create `app/apps/<app-id>/page.tsx` and implementation under `modules/<app-id>/`. Root layout supplies SessionGate; apps layout supplies navigation. Use CSS Modules. Do not duplicate sign-in or add unscoped module styles to globals.css. Life Builder CSS is scoped to `.life-app`.
3. Publish an API contract and OpenAPI under `docs/apps/<app-id>/`. Define validation, permissions, IDs, pagination, freshness, errors, idempotency, stale writes, attribution and any currency/timezone rules.
4. Write a service accepting the authenticated actor, module Store and route path. Validate input with Zod. Use `record()` for server-controlled owner/version fields and `publicDoc()` to remove internal fields.
5. Create a thin Next route through `createModuleRoute`, mapping each method to its manifest action. Authentication and permission checks run before module storage is resolved.
6. Test persistence, retries, permission denial, anonymous denial, cookie-origin checks, updates/version conflicts and isolation. Inject MemoryStore dependencies into the wrapper; see platform.test.ts.
7. Run repository checks and follow the authorized codex/ PR/merge workflow. Automatic deployment provisions the declared container before deploying the image.

Example manifest entry (synthetic):

```json
{
  "id": "reading-log",
  "name": "Reading Log",
  "description": "Track books and reading notes.",
  "route": "/apps/reading-log",
  "status": "preview",
  "icon": "▤",
  "container": "reading-log",
  "permissions": ["reading-log:read", "reading-log:report"]
}
```

Thin route:

```ts
import { createModuleRoute } from "@/lib/platform/module-api";
import { readingService } from "@/modules/reading-log/service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const route = createModuleRoute("reading-log", {
  GET: { permission: "reading-log:read", handle: readingService },
  POST: { permission: "reading-log:report", handle: readingService },
});
export { route as GET, route as POST };
```

Return `json(...)` from the HTTP helper and throw ApiError/Zod errors; the wrapper creates safe errors with request IDs. Do not trust submitted actor, owner, permission or container names.

## Reusing Cosmos

`getCosmosClient()` supplies one server-side SDK client to every app store. `getModuleStore("<fixed-app-id>")` selects its registered container; the route wrapper passes this Store to your service. Containers are created by `scripts/deploy.py` through Bicep, not on each request. The existing account, database, managed identity and authorized resource group are reused.

Local explicit `STORE_MODE=file` uses a separate ignored file per module. Production requires Cosmos and managed identity. The server fixes the partition to `owner`: this is a single-user design. Multiple users require a partition/auth redesign.

Keep records and idempotency/audit records in the same module container/partition. Import from `lib/platform/commands.ts` and reuse `command(store, actor, key, payload, run)` for transactional writes; include app ID, method, route and validated data in the hashed payload. Identical retries replay saved results before version checks; changed requests with the same key fail. Use `checkVersion()` and the previous document for updates; Cosmos also checks `_etag`. Batches allow 100 records including the audit.

Store.all is a bounded MVP partition scan with a 10,000-record limit. Notes offers API pagination over this scan, not a scalable database-page abstraction. Larger apps should add a module repository using `getModuleContainer("<fixed-app-id>")` from the shared SDK helper, parameterized queries, server-selected partition, constrained continuation tokens and documented page limits. Keep the wrapper's auth checks and transactional write rules.

Containers must be unique and cannot reuse `records`. Defaults use `/userId` and consistent indexing. Specialized indexes, TTL or partition policies require a reviewed infrastructure change and migration plan. Incremental deployments retain retired containers; removing a card does not delete data. Do not recreate containers to update a schema.

## Agent credentials

The existing owner-only `POST /api/v1/agents` accepts actions declared in the manifest. A module-only agent uses the existing required `goalIds: ["*"]` field and only its app's actions. Goal IDs do not grant learning permissions. Use a separate private credential per agent; revoke through the existing identity API.

```json
{
  "name": "Reading Log agent",
  "goalIds": ["*"],
  "permissions": ["reading-log:read", "reading-log:report"]
}
```

Shared signed sessions and owner credentials work across apps. Agent tokens use the central identity store and require explicit app actions. UI/card registration grants no API access. Never copy identities into module containers, expose Cosmos credentials to browsers, or publish personal data in Git.

Cross-app writes call the target app's authenticated API and require its permissions. Assistant summaries need a documented scoped endpoint and retrieval timestamp. Module ownership alone does not authorize calendar writes.

## Compatibility

Home renders manifest cards without database queries. Optional module failures cannot block it or Life Builder. Trading Journal and Robinhood remain planned cards with no invented results. Older root/email links still reach Home and its Life Builder card.

Keep the eight-hour signed cookie, persistent password guard, secure cookie flags, and always-running Azure instance. Verify fresh/sign-in sessions, mobile navigation, direct URLs, style isolation, existing learning/calendar data and agent denial after deployment. See the [Notes contract](apps/example-notes/api-contract.md) and [platform architecture](app-platform-plan.md).
