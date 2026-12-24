# LogFolio requirements — proposed MVP

Requirements only. No implementation, deployment, live imports or brokerage orders have been performed by this package.

## Registration and ownership

Retain the existing planned catalog ID `robinhood-tracker`; change its display name to **LogFolio** on implementation. Route `/apps/robinhood-tracker`; API `/api/apps/robinhood-tracker/v1`; new isolated container `robinhood-tracker`, partition `/userId` with the platform's fixed server-resolved owner. Actions: `robinhood-tracker:read`, `robinhood-tracker:report`, `robinhood-tracker:goals`, `robinhood-tracker:notes`, `robinhood-tracker:delete`. Keep planned until implementation; preview only after verified authenticated persistence. Keep the separate `trading-journal` card for decision reviews and lessons; this module owns imported brokerage facts, performance, balances and financial goals. Shared learning stays in Life Builder.

## Purpose and supported inputs

Track saved brokerage results and account values, open readable daily reports from charts, and track financial targets. Support **manual structured report entry**, normalized JSON file import and authenticated agent API import using the same validation. No CSV/PDF parser or live connector in MVP. Browser uploads JSON to the module API; it never writes a local goals.json directly. JSON export is portable backup, not a second authority.

Verified local sources: the LogFolio static UI, local goal-saving server and README; goals_model.py validates profit/portfolio goals, derives boxes, stores acknowledged achievement and supports reopening; daily reporting SKILL.md and import_logfolio.py consume normalized daily.json, masked trade-summary-source.json and account-values.json, retain account/ticker discrepancies and embed readable report bodies. Helpers render/import existing files; they do not fetch brokerage data themselves. Existing source supports equity, options and crypto reporting, timestamped fills, broker realized totals, ticker realizing history, pending expiration and coverage notes. Historical balance estimates exist locally and are explicitly approximate. Agent-side Robinhood tools have worked previously but **none are exposed in this session**. No verified server-side Robinhood integration, credentials or dependable scheduled execution is available. Local file capabilities are verified by source inspection, not a fresh live brokerage fetch.

## Journeys and layout

1. Shared sign-in → LogFolio → Real dashboard, initially empty; select account/date/ticker. Mock uses isolated synthetic fixtures and never creates Real records.
2. Import one account mapping and a dated report; preview totals, coverage, source time and discrepancy; save → reload → same persisted report and account value.
3. Hover/focus any daily chart point for date/account/result; click/tap/Enter opens the corresponding daily report. Keyboard arrows browse points. Dates without reports display a gap rather than invented zero.
4. Calendar/monthly/ticker pages share filters. All-account performance uses broker account aggregates; ticker views use source realizing history. SPX/SPXW grouping is explicit and retains raw symbols.
5. Create portfolio-value or realized-profit goal: start, deadline, scope, target, dollars per box. Show achieved boxes plus next 20; Show all expands. Server derives progress from reports. Losses can uncheck active boxes; partial boxes fill proportionally.
6. When target is reached with complete coverage and no pending activity, user acknowledges Move to achieved. Achieved (N) opens frozen completion snapshots. Reopen resumes current report-derived progress. No automatic archive or silent completion.
7. Add a private report note separately from imported facts; refreshing a report preserves notes and prior revisions.

Desktop: shared Home/app switcher, module sidebar, top Real/Mock selector and scope filters, cards/charts, recent reports. Mobile: compact navigation, stacked cards, scrollable calendar and touch-sized controls. Dedicated full report route and accessible drawer; report content must work without file:// iframes. UI template defines states.

## Financial rules

USD MVP; source decimal strings preserved, arbitrary precision arithmetic; display rounded only after aggregation. Realized profit, unrealized profit, option premium/cash flow, buying power and observed portfolio value remain different fields. Unknown is null, never zero. Do not call broker P/L net-after-fees without evidence; store fee inclusion explicitly. External cash flows are separate and do not become profit. Daily portfolio change is latest complete observed total minus prior complete comparable observed total; it is not investment return. Ticker goals use source history; all-ticker goals use broker account totals. Portfolio goals use observed values only, with an explicit manual or observed baseline. Estimated balances never satisfy portfolio goals. Missing scope/day coverage or pending postings block acknowledgement, while reconciliation warnings are visible. Dates use America/Los_Angeles with inclusive goal boundaries; retrieval/observation timestamps are offset-aware instants. Never backdate current portfolio values.

## Acceptance criteria

- Shared session, agent actions and cookie-origin protection applied before module storage; anonymous/cross-module actors denied. Existing Life Builder /api/v1, learning progress, home and other styles remain unchanged.
- Real starts empty; fixtures only in Mock. Every query/mutation is dataset-scoped and account IDs cannot cross datasets.
- Structured/file/API imports return only after atomic persistence; identical retry replays; changed key returns 409; stale versions 412. Prior report revisions and independent personal notes survive refresh.
- Reports, calendar, dashboard and goals agree after successful import. Unknown totals/coverage remain visible; no fake balancing ticker. Charts open correct date reports including keyboard/touch.
- Observations retain actual observation dates and per-account timestamps. Partial account values never produce a complete combined total.
- Goal create/edit persists after reload; loss/partial progress, deadline and coverage tested; achievement is explicitly acknowledged and frozen; reopen/archived views work separately for Real/Mock.
- Safe report rendering escapes text, sanitizes Markdown and rejects scripts/raw HTML imports. JSON exports exclude platform internals and credentials.
- Test meaningful persistence, retries, denial, dataset isolation, pagination, DST, currency rounding, corrections and read-after-write; validate repository checks before implementation PR/ready claim.

## Dependencies, defaults and exclusions

Reuse SessionGate, app navigation, createModuleRoute, shared Cosmos client, record/publicDoc, command/checkVersion and central actor credentials. The current Store.all/command helper scans at most 10,000 documents: this is inadequate for long history with revisions. Builder must add a scoped query/transaction repository before full-history import; see data contract. Import only one compact day per atomic command; no background jobs or unbounded batches.

Default USD, Pacific timezone, Real mode, all registered accounts, inclusive dates, no symbol remapping except explicit SPX family view. Account IDs are opaque stable aliases; full account numbers forbidden. All-account completeness requires the report's account-scope snapshot to match the selected scope. Missing historic days remain unknown, including weekends unless verified no-activity reports exist.

Excluded: order placement, brokerage writes, automated strategy decisions, tax reporting, guaranteed fee-adjusted returns, live market charts/indicators, automated email or new schedules, direct database writes, chart-derived execution prices without source evidence, manually checked goals, multi-user partition redesign. Trading/technical learning updates use the existing learning API and server-calculated progress; financial goals here do not award learning credit.

Blockers: implemented/deployed module contract and scoped credential; scalable repository with shared transaction semantics; fresh connector access for current reports. No blocker prevents requirements review or synthetic UI work. Source-file mapping must be finalized against adapters before live import. Existing histories and goals are migrated only after the deployed API handoff, through authenticated requests.
