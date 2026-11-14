# Clearside spike: run log and browser checklist

Throwaway Forge app that proves the Preview modules before the real build. **Not the real app.** Delete it after the checklist is green.

## What is in the spike

| Module | Key | What it proves | Docs checked (2026-11-14) |
|---|---|---|---|
| `jira:issuePanel` (UI Kit, `render: native`) | `spike-issue-panel` | Panel loads, calls a resolver, writes and reads Forge SQL | https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/ |
| `jira:workflowValidator` (function variant, **Preview**) | `spike-hold-validator` | Returns `{ result: false, errorMessage }` when the summary contains `[HOLD]` | https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/ |
| `rovo:agent` | `spike-agent` | Agent appears in Rovo Chat, uses the action and the skill | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/ |
| `action` (`actionVerb: GET`) | `get-spike-status` | Read-only action; logs the invoking user's accountId from context | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/ |
| `rovo:skill` (**Preview**) | `spike-status-check` (`skills/spike-status-check/SKILL.md`) | Skill deploys to production and is listed for the agent | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/ |
| `rovo:mcp` (**Preview**) | `spike-mcp` | Exposes `get-spike-status` as a tool | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/ |
| `sql` (`engine: mysql`) + `migrationRunner` | `main` | One table `spike_events`; migrations run hourly and on demand | https://developer.atlassian.com/platform/forge/storage-reference/sql-tutorial/ |
| `scheduledTrigger` (`interval: hour`) | `spike-migrations` | Runs the migration | https://developer.atlassian.com/platform/forge/manifest-reference/modules/scheduled-trigger/ |

Runtime `nodejs24.x` (listed as recommended in the manifest reference). Scope: `read:jira-work` only (the validator reads the work item summary). Whether Forge SQL needs an extra scope is UNVERIFIED; `forge lint` will say.

Dependencies are pinned: `@forge/api` 8.5.0, `@forge/bridge` 7.3.0, `@forge/react` 12.5.0, `@forge/resolver` 2.0.2, `@forge/sql` 4.0.10, `react` 18.3.1.

## What was run in the cloud workspace (2026-11-14)

| Step | Result |
|---|---|
| Node version | v22.23.4; `@forge/cli` 15.1.0 requires `^22.23.4 \|\| ^24.22.1 \|\| >=26.12.1`: OK |
| `npm install -g @forge/cli@latest` | OK, `forge --version` = 15.1.0 |
| `forge settings set usage-analytics false` | OK (required before `--non-interactive` commands) |
| `npm install` in `spike/` | OK |
| Manifest vs the CLI's bundled JSON schema (`@forge/manifest` 13.9.0, ajv) | **valid**; negative control (bogus module + bogus field) correctly **invalid** |
| `forge lint` | Not run: needs `app.id` (from `forge register`) and a login |
| `FORGE_EMAIL`, `FORGE_API_TOKEN` | **Not set** in this session when checked (values never printed) |
| `forge site provision` | **Not run** (no credentials) |
| `forge register` | **Not run** |
| `forge deploy` | **Not run** |
| `forge install --demo-site` | **Not run** |
| `forge eligibility` | **Not run** |
| Upload host from deploy | **Unknown until a deploy runs.** Run `forge deploy --verbose` and check `$HTTPS_PROXY/__agentproxy/status`, or watch the upload URL in the verbose log |

## To finish (in the cloud session once the variables are set, or in WSL)

```bash
cd spike
forge site provision            # report site URL and expiry
forge register clearside-spike  # writes app.id into manifest.yml
forge lint
forge deploy --verbose          # note the artifact upload host
forge install --demo-site       # short form: forge install -d
forge eligibility
```

`forge register` changes `manifest.yml` (adds `app.id`). The app ID is not a secret; committing it is fine. Never commit `.env` files or tokens; `spike/.gitignore` excludes `.env*` and `node_modules/`.

## Browser checklist (Eddy confirms on the demo site)

- [ ] **Agent visible in Rovo Chat:** open Rovo Chat, open the agent list, find "Clearside spike agent".
- [ ] **Action invoked:** ask "What is the spike status?". The reply includes a row count. `forge logs` shows `get-spike-status-fn` ran. Note where the invoking user's accountId appears: `invokedBy` in the reply should be your accountId, not `unknown`. This answers the open question about context shape for the actor engine.
- [ ] **Skill listed:** the agent's configuration in Studio shows `spike-status-check`. Ask a question that should route through the skill and check the logs.
- [ ] **Validator addable to a company-managed workflow:** in a company-managed Jira project, edit the workflow, add a validator to a transition, pick "Clearside spike hold validator", publish.
- [ ] **Validator blocks a transition:** create a work item with `[HOLD]` in the summary, try the transition: blocked with "Clearside spike: blocked because the summary contains [HOLD]." Remove `[HOLD]`: the transition succeeds.
- [ ] **SQL write and read:** open the work item, expand "Clearside spike" panel, press "Write a SQL row". The row count goes up and "Latest" shows the work item key. Reload: the count persists.
- [ ] **MCP tool listed:** Rovo Studio custom agent > Connected apps > Clearside spike shows `get-spike-status`. Optional external client: Admin > Apps > Sites > Connected apps > Clearside spike > Tools on, then `claude mcp add --transport http clearside-spike https://mcp.atlassian.com/forge/<appId>` and `/mcp` to sign in.
- [ ] **Eligibility result:** paste the `forge eligibility` output here (Runs on Atlassian yes / no and why). Watch for the known Forge SQL note.

Result notes:

| Check | Pass / fail | Notes |
|---|---|---|
| Agent visible | | |
| Action invoked (+ where accountId appears) | | |
| Skill listed | | |
| Validator addable | | |
| Validator blocks | | |
| SQL write / read | | |
| MCP tool listed | | |
| Eligibility | | |
| Upload host | | |
