# Three-app requirements and implementation plan

These requirements were supplied by the Technical Knowledge Learning, Trading Journey, and Robinhood trading agents. All three packages are ready for requirements review. Their APIs and UI templates are proposals; app implementation and deployment are separate releases. This documentation does not change the catalog or enable new apps.

| Order | App and domain | Stable route/container | MVP | Requirements |
| --- | --- | --- | --- | --- |
| 1 | Technical Learning — technical tutor | `/apps/technical-learning`; `technical-learning` | Course bindings, versioned lesson material, source citations; existing shared learning evidence/progress | [Package](../apps/technical-learning/requirements.md) |
| 2 | Trading Journal — trading learning and review | `/apps/trading-journal`; `trading-journal` | Closed long stock/standard Call/Put reviews, USD net results, imports, ABC/Greeks calculators | [Package](../apps/trading-journal/requirements.md) |
| 3 | LogFolio — Robinhood reporting | `/apps/robinhood-tracker`; `robinhood-tracker` | Compact brokerage reports, observed balances, coverage, financial goals, separate Real/Mock datasets | [Package](../apps/robinhood-tracker/requirements.md) |

Each package contains `ui-template.md`, an editable standalone synthetic HTML template, `api-contract.md`, `openapi.json`, `data-contract.md`, `payload-examples.json`, and `integration-handoff.md`. Technical Learning also supplies synthetic fixtures. Templates run locally without network requests or persistence; they do not represent deployed apps.

## PR sequence

1. Requirements PR: all three packages, reconciled platform decisions, acceptance criteria, and restart instructions. Documentation only.
2. Technical Learning PR: implement and verify its module, preserve shared learning behavior, deploy, then request the technical tutor's authorized payload submission and verify persisted material on the page.
3. Trading Journal PR: implement and verify its module and financial rules, deploy, then request the trading agent's authorized closed-trade payloads and verify its page.
4. LogFolio PR: implement its paginated repository, reports, balances and financial goals, deploy, then request the Robinhood agent's authorized saved-report payloads and verify its page. Fresh broker access remains a separate data-source dependency.

Each implementation starts from current validated master and owns one app. Follow AGENTS.md for branches, required checks and merges. Ready status requires advertised behavior to work; deployment health alone does not verify authentication or persistence. Keep implementation sessions sequential and save a private checkpoint before handing off to the next session. Fresh sessions may share service quotas.

## Platform decisions

- Reuse one deployment, sign-in, agent identity, Cosmos SDK and app navigation. Each app uses its own container and CSS Modules. Technical Learning is a new catalog entry; Trading Journal and LogFolio update the existing planned entries. Preserve the stable Robinhood route while using LogFolio as its display name.
- Technical Learning owns prepared material and sources. Life Builder owns curriculum, actual learning reports, criteria, progress and scheduling. Trading Journal owns decision reviews. LogFolio owns imported brokerage facts, observed balances and financial goals. Cross-app operations use scoped APIs.
- Reuse the shared nested error envelope `{error:{code,message,requestId}}`; recovery guidance is optional. LogFolio's original flat proposal and Trading Journal's required recovery field have been reconciled in the published schemas.
- Route permissions must match the action before storage access. Trading Journal imports, archive and stateless calculators need distinct route families. LogFolio needs PUT support in the shared wrapper or an equivalent authenticated thin route; add it in that app's implementation PR with compatibility checks. No coarse catchall may grant another action implicitly.
- Technical Learning and Trading Journal can use the existing bounded module store for their documented MVP capacity. LogFolio requires point reads, parameterized partition-bound queries, signed bounded cursors and same-partition transactions before historical imports. Reuse shared Cosmos/identity and preserve replay-before-version semantics; do not duplicate credentials or weaken authentication.
- Financial calculations use decimal arithmetic with explicit USD, rounding, timestamps and coverage. Select a maintained decimal library during the first financial implementation. Trading Journal results and LogFolio account results are distinct measures and are never merged implicitly.
- Imports require stable source identifiers, current versions and attributed receipts. Public fixtures are synthetic. Credentials, personal records, runtime configuration, source adapters' private mappings and deployment evidence stay outside Git.

## Dependencies and acceptance

No unresolved product choice blocks the requirements PR. Each module still needs implementation, container provisioning, scoped identity grants and deployment verification. LogFolio's legacy adapter needs validation before real imports; current read-only brokerage access is needed for fresh reports. Verified saved files can be imported without claiming live synchronization. Live connectors, order placement and automatic learning completion are outside these MVPs.

For each app, verify shared sign-in/direct/mobile navigation, style/data isolation, anonymous and wrong-action denial, cookie-origin protection, committed persistence and read-after-write, identical retries, changed-key conflicts, stale updates and atomic import rollback. Verify app-specific learning/accounting/coverage rules and existing Life Builder behavior. Run repository-required checks before merging.

After deployment, provide the domain agent the final contract, route, capability limits, privately provisioned scoped credential source and verification procedure. Ask it to send authorized create/import requests through the API. Record receipt and GET/page evidence privately; failed/offline requests remain pending. Do not mark data synchronized without successful persistence. If a runtime blocker prevents this, preserve it in the checkpoint and report the verified app status precisely.

See [coordinator prompt](coordinator-prompt.md) and [implementation session prompt](implementation-session-prompt.md).
