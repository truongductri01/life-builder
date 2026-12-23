# Repository instructions

Keep personal configuration outside this repository. Publish reusable application code, parameterized infrastructure, agent skills, and blank knowledge templates. Use synthetic examples and configuration placeholders. Never copy a user's live knowledge vault, personal goals/history, local paths, credentials, actual Azure identifiers, resource names, or service URLs into committed content.

Read relevant existing project instructions before editing. For application work, use skills/life-website-builder/SKILL.md and docs/learning-agent-contract.md. Life Builder clients share its existing API and completion/progress service. For additional apps, read docs/app-agent-onboarding.md and docs/app-platform-plan.md; reuse shared sessions, identity, Cosmos client and module API wrapper. Register apps/containers/actions in web-app/modules/catalog.json and isolate their data and styles. Deploy only to the privately configured authorized development resource group; do not create another group by default.

Validate changed behavior and inspect the exact files being published. Report repository, checks, and deployment status based on verified outcomes.

## Authorized branch and merge workflow

For this repository, the owner authorizes agents to create branches, open pull requests, and merge validated changes into master without waiting for owner review. Use codex/ branch names by default.

Run checks appropriate to the change and complete any required repository checks. Resolve conflicts before merging. If validation fails or repository rules block the merge, fix the problem or report the blocker; do not bypass protections. An absence of CI does not replace local validation.

Prefer a merge commit to preserve the branch history and a clear rollback point. Merge the exact validated head commit. Keep master history intact; rollback a merged change through a revert commit in a new branch and the same validated merge workflow. Report the PR link, merge commit, checks, and any remaining limitations after merging.
