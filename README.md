# life-builder
Maintain the agent skills and the web-app source that help with managing life

## Shared app workspace

Home is an authenticated app launcher. Life Builder opens at `/apps/life-builder`; Notes is a working preview at `/apps/example-notes`. Trading Journal and Robinhood Profit Tracker are planned cards. Apps share sign-in, one Cosmos SDK client, GitHub checks and deployment, while owning their pages, contracts, services, styles and containers.

See [app-agent onboarding](docs/app-agent-onboarding.md), [platform architecture](docs/app-platform-plan.md) and the [Notes API](docs/apps/example-notes/api-contract.md).

## Agent foundation

The repository contains the Next.js calendar and learning application, its authenticated API, Cosmos DB integration, parameterized Azure infrastructure, and reusable agent skills. Personal data and deployment configuration stay private.

Repository layout:

- web-app/: frontend and backend application source.
- infra/: parameterized Azure infrastructure.
- scripts/: deployment and maintenance commands.
- skills/: reusable agent skills.
- templates/assistant-knowledge/: blank knowledge structure.
- docs/: public architecture and API contracts.

Install or load the skills using your runtime's supported mechanism. Supply knowledge paths, API credentials, Azure deployment values, and notification preferences privately. An instruction file alone does not create a scheduled agent.

## Run locally

Use Node.js 22+ and pnpm 11.25.0. In web-app/, run pnpm install --frozen-lockfile. Copy .env.example to .env.local and supply private authentication values; explicitly enable STORE_MODE=file for local development. Run pnpm dev and open localhost:3000. Local data is written to ignored .data/. Production requires Cosmos DB and managed identity.

Run pnpm typecheck, pnpm test, and pnpm build from web-app/ to validate. Read [deployment instructions](docs/deployment.md), [OpenAPI](docs/openapi.json), and [learning-agent onboarding](docs/learning-agent-onboarding.md). This development release uses a private browser password with a separate long API credential; Entra browser sign-in is a planned improvement.

## Development authentication

Follow [GitHub and Azure authorization setup](docs/authorization-setup.md) before repository publishing or Azure deployment. Supply deployment values privately; the guide contains placeholders only.

See [local assistant scheduling](docs/assistant-scheduling.md) for daily briefs and reviewable weekly learning plans.

See [daily email notifications](docs/email-notifications.md) for the private sender setup, authenticated preview/send API, and delivery deduplication.
