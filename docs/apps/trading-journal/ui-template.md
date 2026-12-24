# Trading Journal UI template v1

Requirements/design only. `template.html` is an editable standalone synthetic layout mock: it does not call APIs, authenticate, save records or demonstrate production persistence. Open locally without dependencies. Production uses Next.js and CSS Modules inside the shared shell.

## Pages and components

`/apps/trading-journal`: Journal, ABC and Greeks tabs, shared Home/app switcher. Journal has paper/real selector (paper default), closure-date range and ticker filter, scope/freshness line, KPI cards and closed-trade table. Desktop >=960px: table with review panel; 600–959px: compact rows; <=599px: cards with date/symbol/mode/net result and Edit/Review buttons. Filter drawer stacks; no horizontal page overflow at 320px. Accessible labeled controls, keyboard navigation, semantic table and live save status.

Trade detail route `/apps/trading-journal/trades/<id>`: instrument/source/date data, calculated result, process review, revision history and versioned edit/archive actions. Mobile opens a full-page editor instead of squeezing a drawer. Draft survives errors/conflict in component state; no personal localStorage persistence unless explicitly implemented as an opt-in private pending queue.

New trade form: stock/call/put, symbol, required option strike/expiration, fullyClosed confirmation, entry/exit, quantity, costs, closure date/timezone, optional timestamps, paper/real, process quality/error/score/notes/next action, optional learning link. Calculated fields are read-only. Mark missing costs as user-confirmed zero rather than silently assume a complete cost history. Contract-label text never auto-establishes instrument terms.

Import page/panel: choose canonical JSON/CSV or browser backup; parse/adapt locally; show row errors, source mode, terms needing confirmation and duplicate candidates. Select rows, preview, then separate Commit button. Max 25 selected rows per transaction. Display batch result and Verified after detail reads; unresolved rows remain pending. Existing browser examples cannot be imported by opening the app.

ABC tab: account equity, setup risk %, daily loss %, premium entry/stop and A/B/C ratios/triggers. Output per-layer budget/contracts/planned stop loss/premium paid; leftover budget; total premium at risk; stop-loss assumptions. Greeks: premium/spot/IV, signed delta/gamma/theta/vega, move/hours/IV-point change, optional actual premium. Output projection, zero-floor/model warning and observed error. Values are manually entered; show Synthetic example banner when using fixtures. Calculator results do not count as trades or learning completion.

## Interaction/API mapping

| Interaction | API and behavior |
| --- | --- |
| Load filters/table | GET trades with one mode, dates, symbol, limit/cursor; separate GET summary with same filters |
| Open detail/revisions | GET trades/{id}; GET trades/{id}/history |
| Save new | POST trades with stable draft ID/key; use response then GET returned ID |
| Correct review/source fields | PATCH trades/{id} with expectedVersion, reason and complete replacement editable fields; GET detail afterward |
| Archive | POST trades/{id}/archive with reason/version; refresh list/summary |
| Preview import | POST imports/preview; no durable mutation or audit |
| Confirm import | POST imports with idempotency key, selected canonical rows; verify each returned trade ID |
| Calculate | POST calculations/abc or calculations/greeks; stateless authenticated reads, no idempotency key |
| Open learning | Shared Life Builder route; read/report through existing /api/v1 only with separate scopes |

## States

- Empty: no KPI zeros implying missing data; show no trades, unavailable ratios and Add/Import actions. Demo is separate and opt-in.
- Loading: skeleton and disabled duplicate submit; cancel stale filter responses. Show retrieval timestamp after success.
- Validation 400/422: field messages plus error summary; preserve draft; map rejected import row errors by index.
- Unauthorized 401: shared SessionGate/re-sign-in; retain draft in memory. Forbidden 403: action unavailable, no permission escalation.
- Network/429/5xx: Pending, not saved; retry same key/body after capped backoff. An uncertain write requires detail/command replay before another create.
- Conflict 409: duplicate ID/source or key misuse; explain distinct cases. No fuzzy auto-merge.
- Stale 412: show fresh server version and local draft; user chooses discard or deliberate revised submission with new key/current version.
- Archive: confirm exact record/reason, accessible dialog; history visible to read action. No delete promise.
- Calculator: invalid fields inline; incomplete observed premium yields null error. Percentages label percentage points versus fractions explicitly.
- Learning link: unavailable/inaccessible is shown without inventing progress. Prepared exercise, journal count or demo use never marks completed.

## Synthetic fixtures

All fixture records use symbols SYNTH and TEST; dates in 2025; mode paper. Long stock: entry 100.00, exit 104.00, quantity 10, costs 1.00 => net 39.00. Long Call: entry 2.00, exit 1.50, quantity 1, multiplier 100, costs 1.00 => net -51.00. Summary: 2 trades, 1 win/1 loss, winRate 0.500000, net -12.00, expectancy -6.00. These values are illustrative, not brokerage data or return forecasts. Process quality can be followed even on the losing trade.

ABC example: equity 10000, risk 1%, daily 3%, entry 2, stop 1, ratios 20/50/30. Budget 100, loss/contract 100; floors per layer all zero. Show zero-contract limitation rather than allocate an unauthorized extra contract. Greeks example: premium 2, delta .50, gamma .02, theta -.05/day, vega .10/IV point, move 1, 24 hours, IV +1 => 2.56; observed 2.50 => observedMinusProjected -0.06.
