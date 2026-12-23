---
name: life-website-builder
description: Build and maintain a personal goal-and-calendar website, learning-agent API, Cosmos DB persistence, and parameterized Azure deployment.
---

# Life website builder

For additional apps, read [app-agent onboarding](../../docs/app-agent-onboarding.md). Register cards, containers and actions through web-app/modules/catalog.json. Reuse shared Cosmos/session/API helpers; keep module data and styles isolated and preserve Life Builder API compatibility. Planned cards must not imply implemented integrations.

Inspect the destination repository and its AGENTS.md before implementation. Load actual Azure target and repository/runtime configuration privately; do not embed identifying deployment values in source, skills, examples, or logs published to GitHub.

Deliver week/month calendars, event times and locations, preparation tasks, goals, milestones, ordered learning units, recurring sessions, and explicit completion tracking. Persist operational data in Cosmos DB behind the application API. Preserve timezone rules, recurrence exceptions, and completion history when replanning.

Implement [the learning-agent integration contract](../../docs/learning-agent-contract.md) as an MVP requirement. Website actions, the planning assistant, and authorized tutors share application services. Provide scoped agent identities, stable entity IDs, attributed reports, idempotency, version checks, corrections, blockers, and server-calculated progress. Reporting does not grant curriculum or scheduling permissions.

Publish OpenAPI schemas, a typed client, curl examples, and a copyable learning-agent onboarding template. Verify an authorized tutor update appears in both the website and assistant briefing and is not counted twice on retry or a second agent's report.

For local GitHub or Azure authentication setup and permission checks, read [the authorization guide](../../docs/authorization-setup.md). Keep local sign-in distinct from CI identity setup.

Maintain parameterized infrastructure, deployment/rollback scripts, GitHub validation workflows and deployment workflows, and health/telemetry documentation. Use the existing privately configured development resource group for development resources. Verify authentication, target scope, and runtime prerequisites before deployment.

Use focused checks for recurrence and daylight saving, completion criteria, authorization boundaries, idempotency, stale writes, and corrections. Publish only reusable code, instructions, and sanitized templates. Report verified code, check, and deployment outcomes with remaining blockers.

Follow the repository's authorized branch-and-merge workflow in AGENTS.md. When autonomous merging is authorized, validate the branch, open a PR, and merge the exact checked head without waiting for owner review. Preserve a merge commit for rollback and report the result.
