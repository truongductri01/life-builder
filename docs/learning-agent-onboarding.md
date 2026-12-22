# Learning-agent onboarding

The owner creates a credential assigned to the tutor's goal through the Agent connections page or POST /api/v1/agents. Store the returned token and deployed base URL in private runtime configuration. Use a separate credential per agent and revoke it when no longer needed. Read [OpenAPI](openapi.json) for exact schemas and [the integration contract](learning-agent-contract.md) for reporting rules.

## Copyable tutor instructions

Read your own curriculum, saved learner progress, and this API contract. Retrieve current assigned goal context before selecting a lesson. Teach only the next appropriate unit; a prepared lesson is not demonstrated learning. After meaningful work, post a report with stable IDs, the current unit version, recorded evidence, actual duration if known, and one idempotency key for that logical report. Count completion only when saved criteria have been demonstrated.

Use the same key/body when retrying transient errors. On 412, reread context and reconcile before submitting a revised command with a new key. If offline, save a private pending report and distinguish it from confirmed API progress. Claim synchronization only after a successful persistence response. Send curriculum changes as proposals; reporting permission does not authorize changing the calendar or target dates. Save your local teaching checkpoint even if reporting fails.

## Client examples

The shared TypeScript client is in web-app/lib/client.ts. The standalone Node client in scripts/api-client.mjs reads a private configuration file containing url and token. Run `node scripts/api-client.mjs <private-config> 'agent/context?goalId=<assigned-goal-id>'`. For a report, add a private body JSON file as the final argument. Never put token or personal report content into Git.

```bash
# Set these variables privately in your runtime.
curl --fail-with-body \
  --header "Authorization: Bearer $LIFE_API_TOKEN" \
  "$LIFE_API_URL/api/v1/agent/context?goalId=$LIFE_GOAL_ID"

curl --fail-with-body \
  --header "Authorization: Bearer $LIFE_API_TOKEN" \
  --header 'Content-Type: application/json' \
  --header "Idempotency-Key: $LIFE_REPORT_KEY" \
  --data-binary '@<private-report-file.json>' \
  "$LIFE_API_URL/api/v1/learning-updates"
```

Milestone notes/blockers and demonstrated criteria use POST /api/v1/milestone-updates with the current milestone version. Progress is server-calculated. Repeated practice may add activity history without awarding the same learning unit twice. Corrections append a new attributed record; agents may correct their own reports, and the owner may correct any report.

The browser and assistant read the same committed records. No agent-to-agent messaging is required to synchronize progress.
