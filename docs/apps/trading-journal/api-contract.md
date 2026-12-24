# Trading Journal proposed API v1

Base `/api/apps/trading-journal/v1`. OpenAPI 3.1 in openapi.json is the shape contract; data-contract.md specifies financial/relationship validation. These endpoints are requirements, not live services.

## Endpoints and actions

| Method/path | Action | Behavior |
| --- | --- | --- |
| GET /trades | trading-journal:read | Filtered active trades by one required mode; default limit 25/max100, cursor and optional dates/symbol/includeArchived |
| GET /trades/{id} | trading-journal:read | Source record and separate calculated fields; freshness timestamp |
| GET /trades/{id}/history | trading-journal:read | Immutable attributable revisions, limit/cursor |
| POST /trades | trading-journal:report | Create a closed trade with a stable client ID; 201 persisted TradeView |
| PATCH /trades/{id} | trading-journal:report | Correct all editable fields using expectedVersion and reason; source identity/ID immutable; 200 persisted TradeView |
| POST /trades/{id}/archive | trading-journal:archive | Versioned archive with reason; 200 persisted archived TradeView |
| POST /imports/preview | trading-journal:import | Validate <=25 canonical rows/detect duplicates; 200 preview only, no database mutation |
| POST /imports | trading-journal:import | Commit <=25 validated selected rows, receipt/source claims/revisions/audit atomically; 201 receipt |
| GET /summary | trading-journal:read | Entire filtered active set, not visible page; required mode and optional dates/symbol |
| POST /calculations/abc | trading-journal:read | Stateless ABC planned risk and premium calculations |
| POST /calculations/greeks | trading-journal:read | Stateless signed-Greeks local approximation |

Use shared actor/session wrapper. Give imports, calculations and archive their own thin Next route families, with the corresponding action passed to createModuleRoute. Do not put all POST paths behind a report-only catchall. Each route must authenticate and check its correct action before module storage is resolved; unknown paths fail without permission broadening.

Bearer Authorization or existing signed browser cookie. Browser writes require valid website Origin. Every durable POST/PATCH requires Content-Type application/json and Idempotency-Key (1–200 characters), one stable key per logical command. Stateless calculation/preview POSTs need Content-Type and auth/origin but no key. Server actor/timestamps/version/owner/calculated values cannot be supplied. Unknown fields reject. UUID/string versions are opaque; do not compare lexically.

## IDs, versions and commands

POST trade requires unique stable id; an existing ID is 409 RECORD_EXISTS unless the same authenticated command replays. Record+revision+source claim when applicable and command audit commit together. Return only after commit. Use sourceIdentity to reject a second ID for the same imported source. Different manual trades with identical values are possible; report a duplicate candidate instead of fuzzy rejection/merge. imported namespace/key required; changed input with same source is SOURCE_CONFLICT.

PATCH takes expectedVersion/reason/data, where data replaces the complete editable field set. ID/source namespace/key/importedAt/creation attribution remain immutable. Requires active record; archived changes are 409 INVALID_STATE. Archive already archived with a different key is 409; identical replay returns original result. No restore/hard-delete endpoint. Check version, relationships and financial validation before transactional write. Cosmos previous _etag must also match. Do not silently overwrite concurrency.

Hash commands with appId/method/normalizedPath/validatedData. Existing platform actor+key command scope covers all routes in a module; keys must not collide across operations. Same key/body returns original result before checking stale version; changed route/body =409 IDEMPOTENCY_KEY_REUSED. Retain keys/audits for module lifetime in MVP. Responses attribute createdBy/updatedBy and revisions to authenticated actor, not submitted tutor names.

## Financial/time validation

See data-contract.md: only fullyClosed=true long stock/call/put USD standard multipliers; stock option terms null, options require strike/expiration. Integer quantity, bounded nonnegative decimal source strings, positive entry, exit zero permitted. Decimal library mandatory. No implicit short-position sign, split/assignment handling, FX, tax ledger or open/unrealized P&L.

Dates validate calendar reality/timezone, entry<=exit, supplied exit local date equals tradingDate, option exit<=expiration and future closure rejection. Date-only legacy entries have null timestamps. Review score optional 1–10; unknown quality/category explicit. Validate learning link IDs only locally; do not claim shared targets are verified without an authorized target API read.

ABC: positive account/entry, 0<=riskPercent,dailyPercent<=100, 0<=stop<entry; each ratio 0–100 and sum exactly100; three ratios only. budget=account*riskPercent/100; dailyLimit=account*dailyPercent/100; lossPerContract=(entry-stop)*100. Each layer contracts=floor(layerBudget/lossPerContract); premium=contracts*entry*100; plannedStopLoss=contracts*lossPerContract. Output premium can exceed account: calculate but show affordable=false rather than imply feasible execution. Stop is not guaranteed maximum loss; disclose total premium. Zero contracts is valid. Do not reallocate unused budgets automatically.

Greeks: positive premium/spot, delta [-1,1], gamma/vega>=0, signed theta per calendar day; ivPercent>=0, elapsedHours>=0, spot+move>0, ivPercent+ivChangePoints>=0. IV move uses percentage points. P= premium+delta*move+.5*gamma*move^2+theta*elapsedHours/24+vega*ivChangePoints. Return rawProjection, projectedPremium=max(0,P), floored flag, optional observedMinusProjected. Bound all input magnitudes (prices <=1e6; hours<=87600; rates/Greeks <=1e6) and reject outputs exceeding decimal precision rather than infinity. Output local approximation, not executable quote.

## Pagination, summaries and errors

Filters: mode required paper/real, from/to optional inclusive closure dates (from<=to), symbol optional normalized uppercase, includeArchived false default for list only. Summary always excludes archives. Return limit25/max100, ID-ascending live pagination with opaque filter-bound cursor, nextCursor nullable and retrievedAt. A token has bounded length <=2048, validation/signature required; unknown cursor 400 INVALID_CURSOR. No snapshot guarantee; concurrent modifications require refresh. History sorted revision ID ascending with same limit/cursor, tied to trade ID. Parent trade must exist.

Use existing bounded 10,000-document module scan; explicit storage-capacity error prevents partial metrics. Summary denominator is all selected active closed trades in one mode. Return null for empty statistics and missing win/loss/score groups. No P&L/year-equity/drawdown substitutes. Include calculationVersion and scope flags so assistant/UI interpret freshness and omissions correctly.

Error envelope `{error:{code,message,requestId,recovery?}}`; recovery is optional for shared wrapper failures; safe no credentials/partition metadata. Auth401 before forbidden403 before resource404; then malformed/unknown fields400 or body413; idempotency replay/conflict; source/state409; stale412; domain/relationship422. Row previews report row index/code/message without echoing unrelated private records. Durable writes never partially succeed. 429 or 5xx retry with stable original key/body and capped exponential backoff; 412 reread and reconcile with new key only for revised command.

All response field schemas and illustrative initial create/import/update bodies are in openapi.json and payload-examples.json. Read-after-write GET and page refresh confirm persistence; preview/calculation success does not.

## Shared learning

No module completion/milestone/calendar endpoint. Use existing GET /api/v1/agent/context, POST /api/v1/learning-updates and milestone/curriculum proposal APIs with independent assigned learning actions. Preserve criteria, expected versions, idempotency, source attribution and server-calculated progress. Module records can be referenced as reviewed evidence but do not satisfy a criterion automatically. No cross-app or direct Cosmos writes.
