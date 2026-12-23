# Notes preview API

Base: `/api/apps/example-notes/v1`. See [OpenAPI](openapi.json).

This is an empty notes app demonstrating independent module storage. Synthetic notes appear only in tests, not in personal storage.

| Method/path | Action | Result |
| --- | --- | --- |
| GET /entries?limit=25&cursor=<last-id> | example-notes:read | Up to 100 owner notes and nextCursor or null |
| POST /entries | example-notes:write | Persisted note with server ID/version/actor/timestamp |

POST requires Idempotency-Key and strict JSON: title (trimmed, 1–120 characters), text (trimmed, 1–4,000 characters). The server supplies id, userId, type, version, actorId and recordedAt. The note and attributed command record commit atomically. Identical retries return the saved note; changed payloads under the same key return 409.

GET sorts IDs lexically and starts after the supplied last ID. Results are live, not a snapshot; concurrent changes may require refreshing. Unknown cursors return 400. This preview pages over a bounded owner-partition scan; larger modules should implement database paging.

Anonymous requests receive 401; missing actions receive 403. Cookie writes require the website origin. Bad JSON/fields/limits/keys receive 400, oversized JSON 413, stale storage writes 412. Storage problems may receive 503 or a safe 500; wrapper errors include code, message and requestId. Notes do not enter goal/calendar projections.

Updates, deletion and external integrations are outside this preview's contract. Notes persist across deployments. Reuse [app-agent onboarding](../../app-agent-onboarding.md) for other apps.
