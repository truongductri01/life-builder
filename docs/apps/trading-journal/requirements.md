# Trading Journal requirements — proposal v1

Status: requirements only. No module implementation, deployment, brokerage actions or live imports authorized by this package.

## Identity and platform

Name **Trading Journal**; stable app ID **trading-journal**; route `/apps/trading-journal`; API `/api/apps/trading-journal/v1`; proposed container `trading-journal`. This reconciles the existing planned catalog entry; update that entry rather than creating another card. Keep status planned until implemented; preview during verified pilot; ready after acceptance checks. Proposed actions: `trading-journal:read`, `trading-journal:report`, `trading-journal:import`, `trading-journal:archive`. Read covers calculators; report creates/corrects records; import commits batches; archive hides records. Register these actions centrally before issuing credentials.

Use the existing Next.js shell, SessionGate, app switcher, authenticated actor, server Cosmos client, module route wrapper, command/audit helper and existing deployment. CSS Modules must isolate styling. Keep `/api/v1`, Life Builder records, tutor scopes and learning progress intact. All module records and audits use the separate container and server-resolved owner partition. No module copies credentials or identity documents.

## MVP purpose

Help a learner record closed trades, distinguish decision quality from outcome, review errors, calculate net expectancy and practise conditional risk/Greeks scenarios. A journal is a review tool, not an order interface or brokerage account ledger. It must start empty; synthetic examples appear only in a clearly separate demo/template.

Supported trade accounting: fully closed **long stock, long standard Call, long standard Put**, USD, one entry and one exit or explicitly supplied weighted-average prices for a completely closed lot. Paper and real records are separate modes and never silently aggregated. Strategy tags may include long-leaps; the same long-option accounting applies. Selling puts, covered calls, option spreads, partial/open positions, assignment/exercise cash flows and adjusted contracts require a later accounting contract and are rejected in MVP.

## User journeys

1. Open Journal from shared Home; see an empty state and Add closed trade. Enter source prices/quantity/costs, date, paper/real mode and optional review. Save, then show server result and fresh detail read. Refresh retains it.
2. Review a trade: enter process quality (followed/violated/unknown), error category, optional discipline score and next action. Outcome is calculated separately. Correct using the current version; stale writes show a compare/reload panel without losing the draft.
3. Review a filtered period: select paper/real, date range and ticker; see trade count, wins/losses/breakeven, net P&L, average win/loss, expectancy and self-rated discipline. Incomplete groups yield null, not zero. Show retrieval time and calculation version.
4. Import a canonical JSON batch or translate a browser backup/canonical CSV locally. Preview validation and duplicate candidates, confirm selected rows, commit at most 25 atomically, then reread returned IDs and summary. No import implicitly reports learning completion.
5. Use ABC or Greeks tabs: enter synthetic or manually sourced inputs, calculate, and read model assumptions. Calculators are stateless; they create no journal entries or completed units. Do not auto-populate live prices.
6. Archive an accidental record with a reason and version. Record remains in history; default metrics exclude archived records. A separate permission is required. No permanent deletion endpoint in MVP.
7. Open linked learning goal/unit using the shared Life Builder UI. Tutors fetch shared context and report actual evidence through existing `/api/v1/learning-updates`; journal entry counts alone do not award credit.

## Source capabilities verified in local artifacts

- `ba-hung-so-hoc.html` and `ba-hung-quan-ly-von.html`: existing standalone browser workbooks, with localStorage persistence, JSON backup/restore and journal CSV export. Read source code; these are local capabilities, not a deployed module.
- Embedded sheet trade fields: id, date, course, symbol, type, contract, entry, exit, qty, fees, decision, error, score, note. Existing calculation `(exit-entry)*qty*multiplier-fees`, multiplier 1 for stock / 100 for Call/Put. Source journal uses net total / closed-trade count for expectancy and includes breakeven trades.
- ABC inputs: account, risk, daily loss limit, entry, stop, three ratios, triggers/rules. Greeks inputs: spot, premium, delta, gamma, theta, vega, IV, underlying move, elapsed hours, IV change and optional observed premium. Source distinguishes theta sign conventions and IV percentage points.
- Existing catalog: trading-journal is planned, with null container and no permissions; Notes is preview. Notes source demonstrates authenticated module routing, independent storage, idempotency and safe errors. Platform source documents owner partition, bounded 10,000-document scans and 100-document transaction limit.
- Ba Hưng workbook contains Classes 1–3 and local quizzes/exercises. Course text, worksheets and private Google-source links are not publishable app fixtures or licensed content assumed for redistribution.
- No authenticated broker ingestion, Robinhood API, live option-chain feed or live chart subscription was verified for this app. Chart-review artifacts and TradingView skills do not prove brokerage sync. Existing CSV export is verified; a CSV importer is new proposed behavior. APIs in this package are proposed, not live endpoints.

## Acceptance criteria

- Shared sign-in, Home/app navigation and direct mobile URLs work; a journal failure does not block Home or Life Builder.
- Anonymous = 401; a learning-only token cannot read/write journal; report permission cannot archive/import; cookie writes require matching website origin.
- Closed stock/option examples calculate correctly with decimal arithmetic, costs, multiplier and breakeven. Paper/real never mix by default. Invalid instruments/quantities/currency/financial inputs reject explicitly.
- Stable IDs prevent duplicate creates. Identical idempotent retries return the original result; changed requests under one key return 409. Record+audit commit atomically. Stale corrections/archive return 412 and retain user draft.
- Imports preview before commit, reject ambiguous legacy rows, detect source duplicates, cap 25 rows and preserve source provenance. A failed row aborts the entire submitted batch.
- Refresh/detail read verifies persistence. Archiving excludes the record from metrics and leaves attributable history.
- Filtered summary uses the entire filtered supported set, not the visible page. Null ratios are displayed as unavailable. Stored source fields and calculated fields are visibly separated.
- ABC shows planned stop loss separately from total premium at risk. Greeks uses signed theta, hours/24 and IV percentage points; labels local approximation and zero-floor behavior.
- Learning completion uses existing evidence/versions/permissions; no calendar changes or progress projection written by module APIs.
- Required repository checks plus module/isolation/accounting/retry/import/conflict tests pass before preview/ready. Post-deployment verify fresh server reads, refresh, permission denial and existing Life Builder behavior.

## Dependencies and decisions

Default UI language English with optional Vietnamese field labels; do not copy full class text. Default display timezone America/Los_Angeles is a selectable UI preference; each record carries its own IANA timezone and preserves date-only sources. USD only; no FX or tax reporting. Default import mode paper unless explicitly confirmed; legacy/demo source mode unknown must be resolved, never silently treated as real.

The Robinhood module owns brokerage balances/account returns; Trading Journal owns manually reviewed closed trades. Any later cross-module import requires an authenticated target API, explicit transfer authorization and source-level IDs. No shared-container writes.

MVP intentionally excludes live sync, order placement, full portfolio performance, cash-secured-put accounting, open-position unrealized P&L, funding-aware returns, full drawdown, uploads/OCR and automatic learning completion. Drawdown requires an equity/time-series contract and is not derivable reliably from these closed-trade rows alone.

Unresolved but nonblocking defaults: source IDs may be absent in manual records; manual duplicates require review rather than fuzzy auto-merging. Browser backups may contain example trades; explicit row selection is mandatory. Broker formats/credentials are blocked dependencies for future integrations. Final credential and deployed endpoint verification are required at builder handoff. Payload size, query/index design and decimal library selection must meet the attached contracts; no new cloud resource group.
