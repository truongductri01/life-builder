# Trading Journal integration handoff v1

This is a requirements package. Wait for the builder's deployed final API contract and explicit handoff before POSTing any personal journal records. No platform code, manifest, deployment, live records or broker orders are changed here.

## Required setup and identity

Builder registers trading-journal actions/container, implements attached contracts and verifies deployed routing/session/storage. Owner issues an individually attributable private tutor credential through existing `POST /api/v1/agents`: name Trading Journal tutor, `goalIds:["*"]`, actions trading-journal:read/report/import. Archive omitted by default. `goalIds:["*"]` satisfies the shared module-identity schema; it grants no learning access.

For actual learning reports, separately authorize learning:read/learning:report/milestone:report (and curriculum:propose only if required) on explicitly assigned existing learning goal IDs. Prefer separate module and learning credentials where the current identity schema cannot separate wildcard module assignment from scoped learning assignment. Never use a wildcard learning permission just to obtain module access. Store API URL/token/agentId outside Git and course notes; do not print responses containing tokens. Rotate/revoke through central identity API.

## Population workflow after builder handoff

1. Verify final API/version/actions and authenticated GET trades, summary; check existing IDs/source identities first. Record retrieval time. A planned card or an unimplemented route is a blocker, not success.
2. Read privately authorized browser backup/manual data; extract only selected closed trades. Do not copy class HTML, demo dataset, personal notes unrelated to trade review or credentials. Translate using data-contract mapping; confirm mode, option terms, timezone and combined-cost meaning. Ambiguous rows remain pending.
3. Generate stable namespace/source-key/trade IDs once. Use imported external IDs when available; for manual records retain a private draft UUID. Do not derive ID from current time on every retry.
4. Preview <=25 canonical rows via authenticated API. Resolve invalid/duplicate/source-conflict cases without auto-overwriting. Preview is not persistence.
5. Commit authorized selected rows with one idempotency key per stable logical batch. Preserve exact body/key on network/429/5xx retry. On 409 inspect duplicate/key conflict; on 412 GET fresh record/context then submit a consciously revised command with a new key. Keep private pending files labeled unsaved.
6. Verify successful commit through GET each returned trade ID, current summary and actual website page after refresh. Check source fields, costs, multiplier, mode, review, calculationVersion and recordedAt. Only this confirms website persistence; a prepared payload or screenshot mock does not.
7. After actual teaching, fetch shared `/api/v1/agent/context?goalId=...`, respect prerequisites/current versions and report evidence via `/api/v1/learning-updates`. Count reviewed work, not number of imported records. If module save succeeds but learning report fails, disclose separate states and retry learning independently. No cross-container transaction or direct Cosmos writes.

## Verification and responsibilities

Builder: implement/test auth before module access, decimal calculations, versions/idempotency, source dedup, atomic import, mobile/style isolation and preservation of Life Builder. Promote planned→preview→ready based on observed behavior. Provision container through existing deployment only.

Trading agent: populate only after final contract handoff, retain private provenance/pending queue, confirm user-authorized selections, teach/review assigned units, send concise recorded/next-step result. Read existing broker data only through a separately verified authorized source. Current supported population is manual/canonical JSON and local adapters; live broker sync remains blocked.

Post-deployment checklist: anonymous 401; learning-only token 403; report token cannot import/archive; source duplicate rejected; replay does not add another trade; stale PATCH 412; failed import has no partial records; synthetic accounting cases pass; private authorized row persists on page refresh; shared learning update counted once; module outage leaves Life Builder/Home usable. Do not create real duplicate trades merely to test denials.

No notification/email/calendar behavior is requested by this handoff. The assistant may consume GET summary only with trading-journal:read and explicit cross-app briefing integration; retrieval timestamp/scope must accompany metrics. Future Robinhood transfer is a new target-API contract, not direct access to its container.
