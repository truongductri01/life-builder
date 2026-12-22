# GitHub and Azure authorization setup

Complete sign-in on the development machine where the agent runs. The owner's authorization to perform work and the tool's authenticated account permissions are separate requirements. These steps configure local tools; they do not provision cloud resources or deploy the application.

## GitHub

On macOS with Homebrew:

```bash
brew install gh
gh auth login --hostname github.com --git-protocol https --web
gh auth setup-git
```

Follow the browser sign-in prompts with an account that has write access to the destination repository. Approve Git authentication if prompted. Verify the active account locally with `gh auth status` and inspect repository access with `gh repo view '<owner>/<repository>'`.

A public repository can be cloned without authentication; pushing still requires write access. A GitHub plugin's authentication is separate from terminal Git authentication. If a plugin can read but returns `403 Resource not accessible by integration` on writes, check its requested permissions and repository access. Installed GitHub Apps and Authorized GitHub Apps are different settings pages. Users cannot arbitrarily add permissions that an app has not requested; if no writable integration is available, use authenticated Git and GitHub CLI.

Agents should create branches and PRs, validate changes, and merge according to the repository's authorized workflow in [AGENTS.md](../AGENTS.md). Sign-in alone does not expand the owner's authorized task scope.

## Azure

On macOS with Homebrew:

```bash
brew install azure-cli
az login

# Replace placeholders locally; keep actual values out of Git.
export AZURE_SUBSCRIPTION_ID='<your-subscription-id>'
export AZURE_RESOURCE_GROUP='<your-existing-development-resource-group>'

az account set --subscription "$AZURE_SUBSCRIPTION_ID"
az account show --query '{state:state,isDefault:isDefault}' --output json
az group show \
  --subscription "$AZURE_SUBSCRIPTION_ID" \
  --name "$AZURE_RESOURCE_GROUP" \
  --query '{location:location,provisioningState:properties.provisioningState}' \
  --output json
```

Complete the interactive sign-in prompts, including tenant selection if needed. If browser sign-in cannot open, use the Azure CLI's supported device-code login (`az login --use-device-code`). Never paste tokens or device codes into repository files or chat.

Successful account and resource-group reads verify connectivity and read access, not deployment rights. Before provisioning, inspect effective resource-group permissions, including allowed actions and exclusions, and any applicable policies. Resource creation typically requires Contributor or an equivalent scoped role. Creating role assignments requires separate role-assignment permissions; Contributor alone does not grant them. Do not grant broader roles automatically.

The agent should verify the privately configured existing development resource group, report any missing permissions, and avoid resource creation during an authorization check. Deployments use that target only after the implementation and deployment configuration are ready.

## Private configuration

Supply real subscription IDs, resource-group names, tenant/client identifiers, service URLs, credentials, and knowledge-folder paths through private local configuration or protected deployment settings. The `.gitignore` excludes local `.env` files; inspect staged content before publication because ignore rules do not remove already tracked files.

Do not publish sign-in output, raw role-assignment data, tokens, deployment logs containing identifiers, or populated personal knowledge. Public examples must use placeholders. GitHub Actions needs its own federated Azure identity and scoped permissions; local `az login` does not authenticate CI.

For other operating systems or machines without Homebrew, use the official [GitHub CLI installation instructions](https://cli.github.com/) and [Azure CLI installation instructions](https://learn.microsoft.com/cli/azure/install-azure-cli).
