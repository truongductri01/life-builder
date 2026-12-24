# Technical Learning — MVP requirements

Status: requirements proposal; no implementation, deployment, or live data submission authorized by this package. All examples are synthetic.

## Purpose and ownership

Give a learner one place to resume a technical course, read tutor-prepared lesson material, inspect cited sources, and review demonstrated learning. Prepared content and saved learner evidence must remain distinct.

Proposed app ID: `technical-learning`; display name: **Technical Learning**; route: `/apps/technical-learning`; API prefix: `/api/apps/technical-learning/v1`; isolated Cosmos container: `technical-learning`, partition `/userId`. Final catalog reconciliation is documented below after inspection. Share Next.js deployment, authentication/session, authenticated actor identity, Cosmos SDK and module API infrastructure. Registry starts `planned`; mark ready only after implementation and verification.

Module actions: `technical-learning:read`, `technical-learning:write`. Separate shared permissions: `learning:read`, `learning:report`, `milestone:report`, `curriculum:propose`, restricted to assigned goals. Existing learning permission does not grant module access.

Life Builder owns goals, milestones, units, prerequisites, completion evidence, progress calculations, learning updates, scheduling, and curriculum proposals. The module owns course bindings, source metadata, and versioned lesson material. It references shared goal/unit IDs and never maintains a second completion ledger or writes the Life Builder container directly.

## Journeys

1. Open app: list courses; choose a course; retrieve shared context independently of module material. Show the next eligible unit, explained milestone coverage, and last checkpoint. Unknown/unexpanded stages are not complete by default.
2. Resume: open the selected unit, view goal, estimated time, source citations, explanations, exercise and expected checkpoint; only prepared material is displayed. No completion is awarded by opening a lesson.
3. Review: inspect shared evidence/history with actor and timestamps. Tutor evaluates learner answers/code/output before reporting through existing shared APIs. A learner may submit their own evidence through that same API when its policy permits; label the authenticated source honestly.
4. Maintain material: scoped tutor creates source metadata and publishes original lesson material with explicit source/supplement/tooling labels. Update using current version; reconcile conflicts without overwriting others.
5. Import: bind an already-existing assigned goal and upsert sanitized source/lesson material by stable IDs. Shared curriculum import/proposals remain with Life Builder. After save, reread and verify returned IDs, versions, fields, and shared progress independently.

## Acceptance criteria

- Desktop/mobile direct links work under shared sign-in and app switcher; an optional module outage does not block home or Life Builder.
- Course binding rejects inaccessible goals; lesson rejects mismatched goal/unit/source references. Duplicate stable IDs never silently overwrite material.
- Next eligible unit and percentages come from shared context; unavailable progress shows unavailable, not fabricated zero. Unexpanded milestones remain explicitly unexpanded.
- Reading or creating material does not complete a lesson; repeated reports use shared deduplication and do not award credit twice.
- Cited references distinguish printed pages from PDF positions and source-derived explanations from supplements/tooling. Source metadata does not claim server verification of a local PDF.
- Separate module permissions and goal-scoped shared permissions are enforced on every read/write; caller-supplied actor/user/container fields are rejected.
- Mutations return committed records; retries with identical body/key return the saved response, changed body/key reuse conflicts, and stale versions return 412.
- Empty/loading/error/conflict states preserve drafts, offer recovery, and never show unsaved work as persisted.
- API, schema, module isolation, shared learning regression and responsive accessibility checks pass before registration as ready.

## Scope and defaults

MVP supports text/Markdown lessons and metadata-only sources, manual JSON/API import, and existing authenticated learning APIs. Default language English, course ordering from shared units, one owner partition, no deadline introduced. Optional durations stay informational; actual reported duration is separate.

Excluded: PDF upload/storage/extraction, browser filesystem access, code execution/terminal integration, AI chat/model hosting, automated grading, payments/trading/brokerage data, notifications, schedule changes, automatic curriculum expansion, live repository/file sync, public book excerpts and public learner history. No currency/profit calculations apply.

## Dependencies and decisions

Depends on existing registry/module authorization, isolated module store/batch transactions, parameterized Cosmos container provisioning, and shared learning API. Link-first source references and original text avoid requiring new binary storage. Sanitized fixtures are publishable; private import/credentials remain outside Git.

Implementation blocker: final app contract and deployment handoff are required before the tutor sends real module records. Schema/API below are proposals, not claims of deployed support. Choose documented defaults without blocking requirements review; reconcile any catalog/action naming differences before the implementation PR. Existing source capabilities and catalog findings are recorded in the final section.

## Verified capability inventory and reconciliation

Inspected the catalog: Life Builder ready, Notes preview, Trading Journal and Robinhood planned; no technical-learning entry exists. Proposed ID/route/container do not collide. Reuse the declared app-prefixed `:read`/`:write` convention. Add one planned entry in the future implementation PR, leaving other cards unchanged.

Inspected app onboarding, platform plan, module API wrapper, command helper, and Notes API/OpenAPI. Verified in source: authentication and app action checks precede storage resolution; module container comes from fixed registry; shared commands deduplicate per actor/key and transact the audit with changes; stale writes use versions/ETags. Store.all is bounded to 10,000 records and commands permit at most 100 batch records. These are inspected source capabilities, not new deployment verification. Existing authenticated shared learning context/note APIs were previously verified separately; this requirements task sends no requests or records.

Inspected local curriculum, progress, source index and existing project instructions. Verified local capability: indexed source-page text, SHA-256 metadata, reusable lesson notes, stable lesson IDs, saved demonstrated-learning evidence, and a local Go demonstration. The proposed browser cannot access those files directly; authorized tutor API import is the bridge. Do not publish their contents as fixtures.

Defaults fixed for implementation: one course binding per shared goal; one mutable material record per course/unit plus immutable content revisions; metadata-only sources per course; maximum 20 imported records per atomic module import; no automatic web fetching. Course/lesson lists paginate within the documented bounded scan. See data-contract for operational capacity checks. Ready for requirements review; final module endpoints and scoped credential grant remain deployment prerequisites.
