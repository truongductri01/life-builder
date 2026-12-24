# Trading Journal data contract v1

Proposed module container `trading-journal`, partition `/userId`, fixed server value `owner` for the current single-user platform. Never accept userId, actorId, version, container or calculated results as client authority. Use platform `record()`, `publicDoc()`, `checkVersion()` and attributed transactional `command()`. The API contract/OpenAPI defines strict request shapes.

## Documents

| Type | Fields and behavior |
| --- | --- |
| journalTrade | Stable id; instrument object; tradingDate; nullable enteredAt/exitedAt; timezone; mode; entryPrice/exitPrice/quantity/fees; currency; review; nullable learningLink; source; state active/archived; archiveReason nullable; createdAt/updatedAt; createdBy/updatedBy; userId/version/type. |
| tradeRevision | Server ID; tradeId; beforeVersion/afterVersion; actorId; recordedAt; operation create/correct/archive; reason; changed source fields; no credentials. Immutable. |
| importReceipt | Server ID; committed tradeIds; sourceKind; clientBatchId; rowCount; actorId; recordedAt. Each batch is at most 25. |
| sourceIdentity | Deterministic internal ID, source namespace/key hashed with a module prefix; tradeId; sourceDigest; createdAt. Unique claim prevents duplicate source rows across different client IDs. |
| command | Existing platform command ID/hash/result/actorId/recordedAt. Lives in same module partition; identical retry replays original result before version checks. Include app ID, method, normalized path and validated body in command hash. |

No learning units, course completion, identity credentials, account balances or market-feed records in this container. Calculators and summaries are projections, never financial source documents.

## Field rules

- IDs: `^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$`. Client requires a stable trade ID; manual UI generates UUID once per new draft and reuses it on retries. Source import derives IDs from a stable source namespace/key, not line order or current timestamps. Server-generated revision/receipt IDs are opaque stable results on replay.
- instrument: symbol uppercase 1–20 characters, kind stock/call/put, nullable strike/expiration. Stock requires null strike/expiration and multiplier 1. Options require positive strike, expiration YYYY-MM-DD and multiplier 100; reject adjusted/nonstandard multiplier. contractLabel is optional display text, never parsed implicitly to establish terms. Strategy tag plain optional string, max 80.
- Entry/exit source prices: canonical nonnegative decimal strings, maximum six decimal places, no exponent/sign/separators. Entry > 0; exit >= 0; price <= 1,000,000. Strike same bounds and > 0. fees is total entered commissions/transaction costs, nonnegative, max two decimals, <= 1,000,000. Legacy combined fees/taxes are preserved as entered costs with provenance, not reconstructed tax liability.
- quantity: integer 1–1,000,000. Require complete long lot closure; weighted-average entry/exit permitted only if user attests fullyClosed=true. This is aggregate closed-lot accounting, not inferred FIFO, lot matching or partial realization.
- currency USD only; no implicit exchange rates. All outputs use decimal strings. Decimal arithmetic must precede rounding; money rounded half-up to two decimals only at final result. Metrics classify win/loss/breakeven on the rounded net amount. Ratios are nullable six-decimal strings. Never use binary float for journal money.
- mode paper/real mandatory; imports cannot infer it from file name. state active at creation, server-controlled thereafter. All nullable fields must be null or validated values; omit optional request fields to use documented defaults.
- tradingDate: required date of closure in recorded IANA timezone. enteredAt/exitedAt: nullable RFC3339 with offsets; if supplied, entry <= exit and exit local date must equal tradingDate. For options exit date cannot exceed expiration. Date-only legacy records keep timestamps null, never fabricate midnight UTC. Future trade dates/timestamps reject against server now in record timezone; historical synthetic examples remain valid.
- review: course string <=80 default empty; processQuality followed/violated/unknown default unknown; errorCategory none/system/psychology/other/unknown default unknown; disciplineScore integer 1–10 or null; note <=4000 default empty; nextAction <=1000 default empty. Self-rated values are attributed opinions, not verification. Outcome and Good/Bad Win/Loss labels derive from net result plus processQuality; unknown quality and breakeven stay explicit.
- learningLink nullable `{goalId,milestoneId,learningUnitId}`; store opaque references after format checks, not proof of existence/permission/completion. Shared learning UI resolves through its authenticated API; inaccessible or stale links show unavailable. Do not introduce cross-container transactional writes.
- source `{kind:manual|canonical-json|canonical-csv|browser-backup, namespace:string|null, key:string|null, importedAt:string|null}`. Client supplies kind/namespace/key; server supplies importedAt on import. Manual defaults namespace/key null. Imported rows require stable namespace/key. Keep original row digest/schema version in internal provenance; do not store entire browser backup, account credentials or course HTML.

## Accounting and projections

`grossPnl=(exitPrice-entryPrice)*quantity*multiplier`; `entryCost=entryPrice*quantity*multiplier`; `netPnl=grossPnl-fees`; `priceRoi=(exit-entry)/entry`; `netRoi=netPnl/entryCost`. Net P&L is journal realized closed-lot result after entered transaction costs; it excludes omitted costs, taxes, funding and other holdings. Show that scope in the UI.

Summary requires one mode; filters tradingDate inclusive and optional symbol. Exclude archived. `expectancy=sum(netPnl)/count`; winRate=wins/count including breakeven denominator; averageWin only positive outcomes, averageLoss absolute negative outcomes. Empty sets/groups yield null. Discipline average excludes null scores; win/loss ratio null unless both groups exist. Sum per-trade rounded net amounts consistently; expose calculationVersion `journal-v1`. No unrealized result, annualized return or equity drawdown in MVP.

## Relationships, imports and deduplication

All revision/sourceIdentity tradeIds must exist in the same partition and module. A batch creates trade + revision + sourceIdentity for each row, one importReceipt and one command: 25*3+2=77 records, below platform limit 100. Validation and conflict checks happen before any batch commit. Same source namespace/key with same sourceDigest returns duplicate information in preview; commit of an existing source returns 409, except replay of the identical command. Same key with changed digest is SOURCE_CONFLICT, never automatic overwrite. Corrections use explicit versioned trade PATCH, preserving original source identity.

Canonical import is a structured TradeCreate[]; browser/CSV adapters translate locally before preview. Legacy mapping: date→tradingDate; type Stock/Call/Put→instrument.kind; entry/exit→prices; qty→quantity; fees→fees; course→review.course; score→disciplineScore; note→review.note; decision Good/Bad Win/Loss→processQuality only, retaining original text in import notes; error labels map to categories or other with original note. contract free text cannot safely infer expiration/strike; require confirmation. Demo rows require explicit selection and mode. Legacy ID preserved as source key under a caller-chosen stable namespace. Legacy completion flags never imported to learning progress.

## Storage/query limits and lifecycle

MVP reads use the platform bounded partition scan (10,000 total documents including audits and source claims). Fail explicitly when the storage limit is reached; no truncated success. Page size default 25/max 100. Sort filtered trades by ID ascending; cursor is last returned ID and tied to filters, signed/opaque at implementation. Return 400 for invalid cursor; live pagination is not a snapshot. Summary computes the full supported filtered set and returns retrieval time. Imported revision/audit growth counts against this limit; show need for a repository upgrade before capacity is reached.

Default consistent indexing can support MVP scans. Before production growth, add parameterized partition-bound queries with composite indexes for type/state/mode/tradingDate/id and constrained continuation tokens; this requires reviewed infrastructure and query acceptance tests. Do not change partition key or recreate container for a schema revision.

No TTL or hard-delete endpoint in MVP. Archive excludes from normal metrics while preserving audit/source claims. Retain revisions/commands for module lifetime; document owner-controlled export/purge procedure as a later feature. Do not expire idempotency earlier than record history or reimport archived source rows as new trades. Removing catalog entry does not delete records. Personal export is private and outside Git. Explicit purge/retention choices are future work, not silently implemented defaults.
