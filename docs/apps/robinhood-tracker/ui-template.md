# LogFolio UI specification

Open ui-template.html as a standalone editable SYNTHETIC wireframe. It has no network calls or persistence and writes no records. Source text/CSS/fixture amount can be edited directly. Mock preview and Real-empty states, navigation, expanded boxes, achieved view and report drawer work locally. It is a layout template, not an implemented module. Final app uses shared session/navigation and CSS Modules.

Desktop (>=900px): 220px module sidebar; shared Home/app switcher above module; header with Real/Mock and account scope; content max1200px. Off-white background, white rounded cards, dark forest-green headings, positive green, negative red, amber coverage. Do not encode status by color alone. Mobile: compact top navigation and scrollable tabs, filters stack, one-column cards, 44px tap targets, horizontally scrollable calendar, report full-screen route. No nested document iframe.

## Pages/components and API mapping

| Page/component | Interaction | API |
|---|---|---|
| Dashboard summary cards | date/account/ticker filters; freshness and coverage | GET summary + accounts |
| Daily cumulative profit and account value charts | hover/focus tooltip, click/tap/Enter date report; arrows browse; SVG point labels and table equivalent | GET summary / balances → GET reports/{date} |
| Calendar | month arrows, date cells with known/unknown/pending status | GET reports in month → report detail |
| Monthly results | monthly amount/order counts, completeness and discrepancy | GET summary for bounded month ranges |
| Ticker analysis | exact ticker or explicit SPX family, account selector | GET summary with ticker; broker unfiltered total retained separately |
| Daily report | structured summary, account/ticker facts, execution timestamps, pending items and separate notes | GET report + notes; POST/PATCH notes |
| Import | register masked accounts; paste/upload normalized JSON; preview nulls/time/fees/scope and confirm save | POST accounts; GET report version; PUT report |
| Goals | active default, Create/Edit sheet, Refresh progress | GET/POST goals; PATCH goals/{id} |
| Goal milestones | achieved boxes plus next20, partial fill, Show all/less | server Progress; UI-only expansion |
| Goal achievement | Move to achieved with coverage/discrepancy acknowledgement; Achieved(N); Reopen | POST achieve/reopen; GET goals?status=… |

Real and Mock filters apply to every request. Switching mode discards unsaved form only after explicit UI warning; never converts fixtures to Real. Account/date selections persist in URL parameters scoped to module. Direct report route proposed /apps/robinhood-tracker/reports/YYYY-MM-DD?dataset=real, while navigation tabs can use query view. Browser back closes drawer or returns to prior page. Default Real empty state includes Import report action and Mock preview action; no sample totals in Real.

Goal form: title, profit/portfolio choice, start/deadline dates, account/all, ticker/family only for profit, target USD, box USD and portfolio baseline/source. Show predicted number of boxes and amount of final partial box. Profit baseline zero. Observed baseline selection references a server-returned observation ID. Show target as aspiration; no prompts to trade faster to meet a daily quota. Partial/negative gains are visible. Preserve expansion once reached during a session; on reload derive previously reached batches from bounded source-history running maxima; preserve current lower checked count after losses. Achievement is an explicit acknowledgement; frozen card shows date/amount/through and can reopen.

## Required states

- Empty: Real has no reports/goals; missing report date is unknown, not $0. Mock fixtures clearly SYNTHETIC.
- Loading: skeleton cards, aria-busy, disable duplicate Save; no temporary zero flashes.
- Source/storage error: safe message/requestId, retry, last known snapshot labeled stale; never fabricate balances.
- Partial: known subtotal plus incomplete coverage, missing dates, pending chips; complete total unavailable.
- Conflict412: keep draft, fetch newest, display field changes, user reconciles before new command.409 idempotency conflict surfaces error; cursor stale restarts pagination.
- Pending: amount may be realized while settlement pending; distinguish status and source value. Goal acknowledgement disabled until completeness/pending rules pass.
- Achieved: frozen snapshot, hidden from active default, view through Achieved(N); reopened card may lose boxes.
- Form validation: date/range/currency/scope relationships, max1000boxes, no future evidence times, readable server errors.

Accessible charts expose descriptive buttons for each point and a table of dates/amounts/statuses; no hover-only details. Tooltips include date/time, account, source label, amount meaning and report action. Balance axis labels identify scale bounds (e.g. lower/upper account-value axis) so users do not mistake them for holdings. Draw gaps for unknown dates. Modal focus trap, Escape close, restore focus; phone uses dedicated report page. Sanitize user Markdown, no imported scripts/raw HTML. No remote assets in template.
