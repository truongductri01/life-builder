# Development deployment

Non-planned module containers from `web-app/modules/catalog.json` are provisioned through `infra/modules.bicep` before the release image is deployed. The existing account, database and Life Builder records remain in place. Incremental deployments retain retired containers. See [app onboarding](app-agent-onboarding.md) for extension and migration rules.

The application uses Next.js, Cosmos DB for NoSQL, and an Azure Container App with a user-assigned managed identity. Infrastructure is scoped to an existing privately configured resource group. Cosmos local key authentication and registry admin credentials are disabled; the runtime uses identity-based Cosmos access and ACR pull permissions.

The core template creates a serverless Cosmos account, database/container, Basic container registry, consumption environment, logs, and runtime identity. The application keeps one replica running to avoid idle cold starts. This incurs idle compute charges; deployments and restarts can still briefly delay requests. Resources incur Azure charges. Logs have a daily ingestion cap. Do not alter unrelated resources in the target group.

Create a private deployment JSON file outside tracked source with these fields:

```json
{
  "subscriptionId": "<private-subscription-id>",
  "resourceGroup": "<existing-development-resource-group>",
  "prefix": "<lowercase-resource-prefix>",
  "ownerTokenHash": "<sha256-of-owner-access-key>",
  "sessionSecret": "<random-secret-at-least-32-characters>"
}
```

Run `python3 scripts/deploy.py --config <private-file> --tag <release-tag>`. The script provisions the core, builds the image using ACR Tasks, deploys the app, and checks its public health endpoint. All Azure command output and resource metadata stay beside the private configuration, not in Git. For later releases use `--stage app`; for core-only provisioning use `--stage core`. Never put the private config inside the Docker build context.

If storage capacity is unavailable in the default region, set cosmosLocation in private configuration to an approved available region; all resources remain in the existing resource group.

Bootstrap local authentication using [the authorization guide](authorization-setup.md). Resource-provider registration, region capacity, quotas, RBAC propagation, and Azure policy can still affect deployment.

## Sign-in and agent credentials

The browser uses a privately configured password. Only its SHA-256 hash is deployed through appPasswordHash; a separate long owner API key remains configured through ownerTokenHash. The browser exchanges its password for an eight-hour signed HttpOnly, SameSite=Strict cookie, and browser writes require the website origin. Passwords and API keys are not stored in browser local storage.

Five failed password attempts trigger an account-wide 15-minute lockout backed by persistent storage, in addition to process-local throttling. This survives restarts and does not trust a client-provided IP to enforce the account limit. If appPasswordHash is omitted, local/legacy deployments can still use the long owner key for sign-in. A short browser password never becomes a bearer API credential. Entra interactive sign-in is still a planned improvement.

The owner issues individual tutor credentials through the website or POST /api/v1/agents. Credentials are goal-scoped, independently revocable, and stored as hashes. The private session secret deterministically recovers a newly issued key on an idempotent replay; it must remain secret and stable. Rotate affected agent credentials when rotating this secret. Entra interactive sign-in is a planned improvement; this release must not be described as using it.

## GitHub deployment

The deployment workflow is inactive until repository variable AZURE_DEPLOYMENT_ENABLED is true. Configure an Azure app/service principal with a GitHub federated credential restricted to the repository's development environment and Contributor permission on the development resource group. Store AZURE_CLIENT_ID, AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID, and LIFE_DEPLOYMENT_JSON as environment/repository secrets, never source. No client secret is needed. The setup derives the repository-ID-based GitHub OIDC subject used by this integration; a private githubOidcSubject override supports other subject templates. Verify the actual issued subject if login reports a mismatch.

After core provisioning, run `python3 scripts/configure-ci.py --config <private-file> --repo <owner>/<repository>` to configure a repository/environment-restricted federated identity, resource-group-scoped Contributor access, protected GitHub secrets, and the enable flag. The script creates no client secret and keeps detailed setup output private.

Bootstrap core identity/role assignments locally. The app-only CI workflow reuses core outputs and does not create role assignments. Core updates need the appropriate scoped role-assignment permissions. Local az login does not authenticate GitHub Actions.

## Rollback

Revert the merged change on a new branch, validate, and merge. The enabled deployment workflow publishes the reverted version. For an immediate operational rollback, run the deployment script with the previous source checkout and a fresh image tag. Do not rebuild the same mutable image tag. Cosmos data is retained across releases; schema changes must preserve existing documents or include a reviewed migration.

## Health and operational limits

GET /api/v1/health is public and returns no personal data. Verify authenticated calendar/goals and a persisted update separately after deployment. Logs contain request IDs and sanitized error types. The MVP uses a single owner partition, a 10,000-document guard, bounded calendar reads, and append-only update history; larger deployments need pagination and archival. The login rate limiter is process-local and supplements the high-entropy access key; use Entra and stronger perimeter controls before expanding access.
