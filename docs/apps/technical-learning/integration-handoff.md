# Technical tutor integration handoff

Requirements ready for review. Wait for the builder's final deployed module contract, app availability and explicit record-population handoff before submitting real module payloads. This package creates no operational records and does not award learning completion.

## Credentials and scope

Use a separate privately stored central agent credential. Required module actions technical-learning:read/write plus learning:read restricted to assigned goal IDs. Existing actual learning reporting also needs learning:report, milestone:report and, only for proposals, curriculum:propose. Do not broaden goalIds to wildcard for a dual module/learning tutor; use explicit assigned goals. Module-only onboarding wildcard workaround is not a substitute for goal-scoped access. Owner grants actions after catalog registration; preserve existing credential rather than assuming new actions are automatically granted. Never copy tokens into docs, browser fixtures, Git, logs or URLs. Shared browser session uses existing sign-in/cookie/origin safeguards.

## Population procedure after handoff

1. Read local curriculum/progress/index and the builder's final contract. Fetch existing shared context, verify stable IDs/status/evidence and reconcile drift. Preserve local checkpoint even during outage.
2. Create/bind one course to the existing assigned goal via authenticated module API. Map existing source references to metadata-only source records, retaining printed/PDF distinctions and SHA provenance. No book excerpts, absolute paths or credentials in reusable/public imports.
3. Convert relevant original tutor lesson notes into source/supplement/tooling labeled sections; attach chapter/page citations and attributed local source checks. Import only defined units, using existing stable shared unit IDs. Store material readiness separately from learner completion.
4. Generate private module payloads and one stable key per logical import/edit; include expected versions on updates. Send at most 20 records atomically to module /imports. Or use individual create/update endpoints. No direct Cosmos writes and no shared-container access to change status.
5. Verify committed response and GET course/source/lesson/revision pages. Compare IDs/content/versions/actor/timestamps. Independently fetch shared context; importing lesson text must not change completion, milestones or eligibility.
6. After meaningful teaching, save demonstrated checkpoint locally and report actual work through existing shared learning/milestone APIs. Prepared code/explanation is not proof. Use reviewed evidence, actual duration only if known, stable unit/version/key; verify read-after-write and UI evidence. Propose curriculum changes rather than silently expanding it.

## Failure and reconciliation

Pending reports stay in ignored private runtime storage and retain exact request/body/key; do not mark confirmed. Retry timeout/429/5xx with bounded backoff and same command. Idempotency replay precedes version checks; after uncertain response, retry same command or read its committed result. 412 requires fresh context/material and reconciliation; a revised command gets a new key. 409 key reuse requires correcting logical command identity, not hiding a conflict. 400/401/403/413/422 need explicit correction/regrant/smaller atomic payload; do not blindly retry. Shared or module outage must not erase local PROGRESS.md. Source digest changes invalidate check claims until tutor reverifies relevant pages. No autonomous credential/account setup or live filesystem synchronization is promised.

## Verification and builder acceptance

Builder verifies auth/app/goal denial, cookie origin, module isolation, transactional import rollback, create duplicates, identical retry, changed-key-body conflict, stale edits, revision attribution and read-after-write. Regression checks cover existing /api/v1 context/update/progress/calendar services. Mobile/direct-route/style isolation and empty/loading/error/conflict states are inspected. Catalog ready only once these advertised flows work in deployed app; use synthetic records for checks.

Final handoff must supply final endpoints/schema version, app status/route, provisioning readiness, scoped credential source, assigned goal IDs, any migration/capacity differences, and how to inspect persisted content in UI. No feature/design blocker remains for requirements PR: defaults are selected. Runtime blockers are new module not yet implemented/deployed, permissions not yet granted, and no deployed record-population handoff. Existing shared APIs remain usable under existing grants.
