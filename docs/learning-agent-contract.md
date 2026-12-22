# Learning agent integration contract

Status: implemented by the MVP API. See [OpenAPI](openapi.json) and [onboarding](learning-agent-onboarding.md) for schemas and usage. A deployment must be verified separately before claiming these endpoints are live.

## Purpose
Any authorized learning agent, including trading and technical tutors, can retrieve its assigned curriculum and post actual learning updates. The website, the planning assistant, and every tutor see the same resulting progress. Agents use the website API, never direct Cosmos DB access or Markdown edits to change operational status.

## Agent identity and assignment
Register each integration with a stable agent ID, display name, authenticated principal, allowed goal IDs, and allowed actions. Authentication identifies the caller; a submitted agent name is not proof of identity. Resolve the user's user ID and the caller's permissions on the server. Use individually attributable identities or credentials, not a shared unrestricted key.

Expose these permissions independently:
- learning:read — assigned goals, milestones, units, sessions, and relevant updates.
- learning:report — create updates for assigned learning units.
- milestone:report — report blockers and milestone notes within assigned goals.
- curriculum:propose — propose changes to goal structure, milestone criteria, or curriculum.

Reporting progress does not authorize changing fixed events, weekly schedules, target dates, or other agents' goals. Broader actions require explicit assignment. Local Codex agents need a configured API client and credential source; these instruction files alone do not grant access. Store credentials outside Obsidian and Git and document rotation/revocation.

## Required endpoints
| Endpoint | Behavior |
| --- | --- |
| GET /api/v1/agent/context?goalId=... | Assigned goal, milestones, ordered units, criteria, upcoming sessions, blockers, latest updates, versions, and next eligible unit |
| POST /api/v1/learning-updates | Record session work and atomically update affected learning progress |
| GET /api/v1/learning-updates?goalId=...&cursor=... | Paginated history with caller attribution and correction relationships |
| POST /api/v1/milestone-updates | Append a milestone note or set/clear a blocker, with version check |
| POST /api/v1/curriculum-proposals | Submit proposed goal, milestone, or unit changes for review; no immediate application |

Provide the corresponding authorized proposal review/apply operation in the website. GET goal details, calendar, and assistant briefing must reflect committed learning updates without a separate agent synchronization step. Avoid stale cached progress in the MVP; invalidate relevant caches on successful writes.

## Learning update request
Send Authorization: Bearer <token>, Idempotency-Key: <stable-logical-command-id>, and Content-Type: application/json. The following example uses illustrative IDs and time only:

```json
{
  "goalId": "goal-trading",
  "milestoneId": "milestone-risk-basics",
  "learningUnitId": "unit-position-sizing",
  "occurrenceId": "occurrence-session-001",
  "expectedUnitVersion": "v7",
  "kind": "completed",
  "occurredAt": "2030-01-08T04:00:00Z",
  "durationMinutes": 35,
  "summary": "Completed the position-sizing lesson and practice exercises.",
  "evidence": [
    {
      "criterionId": "criterion-position-size-exercise",
      "result": "met",
      "note": "the user completed the exercise correctly."
    }
  ],
  "nextAction": "Review risk-to-reward ratios."
}
```

Supported kinds: started, partial, completed, skipped, blocked, unblocked, and correction. The final OpenAPI schemas must define fields and transitions per kind, with a separate correction schema referencing the update being corrected. A skipped scheduled occurrence leaves the learning unit unfinished. Unblocked clears a blocker without erasing prior completion. A repeated completed report may record a review session but must not count the same unit twice.

Required for a learning report: goalId, milestoneId, learningUnitId, expectedUnitVersion, kind, occurredAt, and summary. occurrenceId is optional for unscheduled learning. durationMinutes, evidence, and nextAction are optional except where the unit's saved completion criteria require evidence. Validate foreign-key relationships, ownership, allowed transitions, timestamp format, numeric bounds, and payload size. Client-reported evidence is attributed evidence, not independent verification. Do not fetch submitted links automatically.

Do not accept caller-supplied overall progress percentages as authoritative. A completed report must satisfy the unit's saved criteria under its configured completion policy; otherwise reject the transition with a useful error or retain a partial report explicitly chosen by the caller.

## Success and errors
A successful learning write returns the update ID, authenticated source agent ID, server recordedAt time, new unit version/status, milestone and goal progress, and next eligible unit. This response confirms persistence, not merely receipt for later processing.

- 400: malformed request or missing required fields.
- 401: authentication missing or invalid.
- 403: caller lacks permission for the operation or goal.
- 404: resource not found; do not disclose inaccessible private resources.
- 409: invalid state transition or reuse of an idempotency key with a different request.
- 412: stale expected version; fetch current context before deciding whether to submit a revised command.
- 422: inconsistent goal/milestone/unit relationships or unmet completion criteria.
- 429/5xx: retry transient failures with backoff and the original idempotency key.

Return a stable error code, readable message, request ID, and safe recovery guidance. Define precedence where errors overlap. Never silently overwrite newer work.

## Persistence and progress rules
Persist append-only learning and milestone reports with authenticated actor, logical command ID, client occurredAt, server recordedAt, and affected entity IDs. Store corrections as new records referencing earlier updates; preserve history. Correction permissions must be explicit, and projections must be recomputed safely.

For the initial single-user Cosmos layout, keep related report, idempotency record, and affected progress documents in the user's partition. Use transactional batches and version checks so the API cannot return success with a report saved but progress unchanged. Handle an idempotent replay before checking the original version so a successful retry returns its saved result. Keep idempotency records long enough to cover documented retry and replay behavior.

Default milestone progress is completed required units / total required units. Completion requires all required units and any separate milestone criteria. Optional units do not inflate the denominator. A milestone with no defined required units/criteria remains undefined or not started rather than automatically complete. Report blockers separately from completion. Goal completion requires its defined success criteria; display milestone-based progress with a documented calculation. Curriculum changes can change the denominator, so apply them as versioned, reviewed changes and expose the reason in history.

The existing POST /api/v1/completions endpoint must use this same domain service and deduplication rules, not a second completion store. Cross-agent reports cannot award duplicate unit credit. Course-session duration and repeated practice can accumulate as activity without increasing completed-unit count.

## Reusable instructions for every learning agent
1. Load this contract and the deployed API configuration.
2. Fetch current assigned goal context before a session; use stable IDs and current versions.
3. Teach or review the next eligible unit, respecting prerequisites and saved criteria.
4. After actual work, submit the appropriate update with one idempotency key per logical report. If offline, retain a pending report and distinguish it from persisted progress.
5. Retry transient failures with the same request and key. On a stale version, reread and reconcile; use a new key only for a revised logical command.
6. Tell the user what was recorded and what comes next. Claim synchronization only after a successful API response.
7. Propose curriculum or scheduling changes rather than changing them through reporting permissions.

## Builder deliverables and acceptance criteria
- Versioned OpenAPI with request/response/error schemas and examples for every supported update kind.
- A shared typed TypeScript API client and curl examples, including authentication setup, retries, and conflict handling.
- A copyable learning-agent instruction template based on the steps above, with onboarding/offboarding instructions.
- Dashboard and goal detail views showing latest activity, source agent, blockers, and completion history.
- Meaningful integration tests: authorized reporting, cross-goal denial, mismatched IDs, identical retry, conflicting key reuse, stale version, duplicate unit completion by two agents, correction, milestone criteria, and immediate read-after-write in the assistant briefing.

End-to-end acceptance: a trading tutor completes an assigned unit; the API commits it once; the website and the planning assistant show the same updated milestone; a technical tutor can update its own assigned curriculum but cannot modify the trading goal unless explicitly granted access.

Curriculum proposals capture the versions of existing targets. Applying a reviewed proposal rejects newer target changes, preserves unit completion history and stable parent relationships, and validates prerequisite references and cycles. Recreate a stale proposal using fresh context.
