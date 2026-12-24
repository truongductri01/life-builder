# Technical Learning UI template

Synthetic design template, not deployed application code. Open ui-template.html directly in a browser; no network calls or credentials. Editing changes only an in-memory mock. Refresh resets mock state. It demonstrates desktop/mobile layout and save/conflict messaging; implementation uses shared shell/session and CSS Modules.

## Pages and components

| Route | Desktop | Mobile |
| --- | --- | --- |
| /apps/technical-learning | Course cards, last checkpoint, independent source/progress freshness | Single column cards; app switcher in shared top bar |
| /apps/technical-learning/courses/{courseId} | Left ordered shared units/stages; main next checkpoint and lesson list; source panel | Unit selector/collapsible stages above main; tabs for lesson/history/sources |
| /apps/technical-learning/lessons/{lessonId} | Lesson goal, estimate, source citations, labeled sections, evidence/history tab; edit panel for scoped writers | Same reading order, full-width editor and sticky save/cancel actions |

Reusable: CourseCard, EligibleUnitCard, MilestoneCoverage (defined/unexpanded), UnitList, LessonSections (source/supplement/tooling badges), CitationCard (printed/PDF separately; unverified/stale), EvidenceHistory (authored reports), MaterialEditor, VersionConflict, AsyncPanel, PaginationControls. Reader views expose material readiness and learner progress separately. Published prepared content does not gain completion. Restricted writers hide editor but API permission remains authoritative.

## Interactions to APIs

- List/open courses: module GET /courses, then GET course detail; independently GET shared agent/context by goalId. Do not let a failed source panel replace valid progress with zero.
- Choose unit: use ordered shared context; GET module lessons filtered client-side within course page to find unique matching learningUnitId; load further pages when necessary. No material yet shows an explicit empty view.
- Read lesson: GET lesson; render sanitized Markdown/citations; optional GET revisions. Source page GET course sources. No write from reading.
- View evidence: existing shared GET learning-updates with server cursor; show actor, evidence, occurredAt and recordedAt. Cursor pagination keeps shared contract.
- Edit/save: GET current lesson; PATCH expectedVersion and stable key; only after committed response re-GET and show Saved. Cancel discards local editor draft after unsaved-change confirmation. No artificial completed button for module material.
- Create course/source/material: respective POST endpoints with stable typed IDs and key. Owner or assigned scoped tutor confirms existing goal/unit relationships. Import JSON uses POST /imports and shows validation preview before submission; no browser PDF/file-system sync.
- Report actual learning: existing shared update API only, preserving policy/evidence/authenticated attribution. UI opens a reviewed evidence form or navigates to existing Life Builder workflow, not an automatic mark-complete action. After shared success refresh shared context/history; module text unchanged.
- Reconcile conflict: retain draft, GET latest, compare side-by-side, explicitly choose revised content, submit new expectedVersion/new key. Never overwrite automatically.

## States and accessibility

Empty course: explain binding/import and provide authorized create action. Missing lesson: show shared unit goal and Material not prepared, preserving next checkpoint. Loading: skeleton within affected panel, aria-busy; existing valid content can remain with freshness label. Error: safe message/request ID, retry same read, distinguish permission/unavailable; no internal stack/token. Offline writes: draft retained, Pending sync label, no Saved claim. Conflict: draft/latest comparison and cancel/retry. Unexpanded stage: no fake denominator or automatic completion. Missing/deleted shared references: unavailable linked unit with correction link, no guessed history.

Keyboard-operable tabs/buttons/forms, visible focus, semantic headings/labels, aria-live save/errors, 44px touch targets, color-independent status labels, no horizontal body scrolling at 360px. All UTC timestamps format in viewer IANA timezone and identify freshness. Synthetic fixture file is editable; it is not importable into production by default.
