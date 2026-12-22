# life-builder
Maintain the agent skills and the web-app source that help with managing life

## Agent foundation

This is a repository-ready instruction package, not an implemented or deployed application. It contains general assistant and website-builder skills, a clean knowledge template, and the learning-agent integration requirements.

Recommended eventual layout:
- web-app/: frontend and backend application source.
- infra/: parameterized Azure infrastructure.
- scripts/: deployment and maintenance commands.
- skills/: reusable agent skills.
- templates/assistant-knowledge/: blank knowledge structure.
- docs/: public architecture and API contracts.

Install or load the skills using your runtime's supported mechanism. Supply knowledge paths, API credentials, Azure deployment values, and notification preferences privately. An instruction file alone does not create a scheduled agent.

No application source or Azure infrastructure is included in this package yet; inspect the destination repository before implementing them.

## Development authentication

Follow [GitHub and Azure authorization setup](docs/authorization-setup.md) before repository publishing or Azure deployment. Supply deployment values privately; the guide contains placeholders only.
