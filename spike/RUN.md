# Safi spike: run log and browser checklist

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

Runtime `nodejs24.x` (listed as recommended in the manifest reference). Scopes: `read:jira-work` (the validator reads the work item summary) and, from version 3.0.0, `read:chat:rovo` (so the MCP tool test runs with the scope present; see SPEC.md section 6.3). Forge SQL needs no extra scope (`forge lint` clean).

Dependencies are pinned: `@forge/api` 8.5.0, `@forge/bridge` 7.3.0, `@forge/react` 12.5.0, `@forge/resolver` 2.0.2, `@forge/sql` 4.0.10, `react` 18.3.1.

## What was run in the cloud workspace (2026-11-14)

### First session (no credentials)

| Step | Result |
|---|---|
| Node version | v22.23.4; `@forge/cli` 15.1.0 requires `^22.23.4 \|\| ^24.22.1 \|\| >=26.12.1`: OK |
| `npm install -g @forge/cli@latest` | OK, `forge --version` = 15.1.0 |
| `npm install` in `spike/` | OK |
| Manifest vs the CLI's bundled JSON schema (`@forge/manifest` 13.9.0, ajv) | **valid**; negative control (bogus module + bogus field) correctly **invalid** |
| `FORGE_EMAIL`, `FORGE_API_TOKEN` | Not set at the time |

### Second session (credentials set)

| Step | Result |
|---|---|
| `FORGE_EMAIL`, `FORGE_API_TOKEN` | Both **set** (values never printed) |
| Fresh container | Reinstalled `@forge/cli` 15.1.0 and ran `npm install` again. `forge whoami` OK |
| `forge settings set usage-analytics false` | OK |
| `forge site provision` | OK. Site **https://one-atlas-huex.atlassian.net** (cloud name `one-atlas-huex`), created 2026-11-14, **expires 2027-02-12**, status `active`. The CLI's wait timed out while the job was still `RUNNING`; it finished in the background and `forge install --demo-site` found it |
| `forge register` (first try) | Registered as `clearside-spike` (app id `4415decf-804c-45cb-b50e-2a1b3e907039`) in a new Developer Space **Safi** (`e4fb997e-4aed-4c5a-a096-bfd78f3c61b7`). The account had none, and the CLI asks for the space name with no flag for it, so it was answered through a pseudo-terminal. Replaced by `safi-spike` below, then uninstalled from the demo site |
| `forge register safi-spike -y -s <Safi space id>` | **OK.** Terms accepted with `-y`. App id `ari:cloud:ecosystem::app/9637baad-1b43-4cf6-8657-3de99563eb69` is now in `manifest.yml`. Environments created: production, staging, development |
| `forge lint` | **No issues found.** No extra scope requested for Forge SQL |
| `forge deploy --verbose` | **Deployed** `safi-spike` to `development`, app version 2.0.0 (the same result for `clearside-spike` earlier). Hosted resources uploaded (1). CLI printed "We've detected new scopes or egress URLs", which is expected on a first deploy before install |
| Upload host | **`deployment-artifacts-914424261525-us-west-2.s3.us-west-2.amazonaws.com`** (pre-signed S3 PUT for the manifest and the app archive). All other calls went to `api.atlassian.com/graphql`. Nothing was blocked by the session proxy |
| `forge install --demo-site` | Run as `forge install --demo-site --product jira --environment development --confirm-scopes --non-interactive` (non-interactive mode needs product and environment). **Installed in Jira on one-atlas-huex.atlassian.net** (`clearside-spike` first, uninstalled later; then `safi-spike`). Scopes: `read:jira-work`. The CLI warns that this installs a development app on a production site, which is expected for a spike |
| `forge eligibility` | **Eligible for Runs on Atlassian** for `safi-spike` (version 2.0.0, `development`). No Forge SQL note shown |
| `forge uninstall` (clearside-spike) | `forge uninstall --app-id-override 4415decf-804c-45cb-b50e-2a1b3e907039 -s one-atlas-huex.atlassian.net -p jira -e development`: **uninstalled**; `forge install list` for it shows no installations. The app registration still exists until it is deleted in the developer console |
| Rename to Safi, redeploy | All display names and messages renamed from Clearside to Safi. `forge lint` clean. `forge deploy --verbose` deployed **2.1.0** to `development`, still eligible for Runs on Atlassian. `forge install list`: installed in Jira on one-atlas-huex.atlassian.net, **Up-to-date** |
| Add `read:chat:rovo` (third session) | `forge lint` asked for one approval: "major version upgrade ... Change due to scope modification" (`MAJOR_VERSION_RULE`). `forge deploy --verbose -e development --non-interactive --approve MAJOR_VERSION_RULE` deployed **3.0.0** to `development`. `forge install --upgrade --site one-atlas-huex.atlassian.net --product jira --environment development --confirm-scopes --non-interactive` listed the added scope `read:chat:rovo` and printed "Upgrade complete!". No separate admin approval was needed: the CLI upgrade (run with the FORGE_EMAIL account) applied the major version directly, with no step in the site's Manage apps screen. `forge install list`: version **3**, **Up-to-date**. `forge eligibility`: 3.0.0 eligible for Runs on Atlassian |

## To repeat elsewhere (WSL)

```bash
cd spike
forge site provision
forge lint
forge deploy --verbose
forge install --demo-site --product jira --environment development
forge eligibility
```

`manifest.yml` now carries `app.id`. The app ID is not a secret; committing it is fine. Never commit `.env` files or tokens; `spike/.gitignore` excludes `.env*` and `node_modules/`.

## Browser checklist (Eddy confirms on the demo site)

- [x] **Agent visible in Rovo Chat:** open Rovo Chat, open the agent list, find "Safi spike agent".
- [x] **Action invoked:** ask "What is the spike status?". The reply includes a row count. `forge logs` shows `get-spike-status-fn` ran. Note where the invoking user's accountId appears: `invokedBy` in the reply should be your accountId, not `unknown`. This answers the open question about context shape for the actor engine.
- [ ] **Skill listed:** the agent's configuration in Studio shows `spike-status-check`. Ask a question that should route through the skill and check the logs.
- [x] **Validator addable to a company-managed workflow:** in a company-managed Jira project, edit the workflow, add a validator to a transition, pick "Safi spike hold validator", publish.
- [ ] **Validator blocks a transition:** create a work item with `[HOLD]` in the summary, try the transition: blocked with "Safi spike: blocked because the summary contains [HOLD]." Remove `[HOLD]`: the transition succeeds.
- [x] **SQL write and read:** open the work item, expand "Safi spike" panel, press "Write a SQL row". The row count goes up and "Latest" shows the work item key. Reload: the count persists.
- [ ] **MCP tool listed:** Rovo Studio custom agent > Connected apps > Safi spike shows `get-spike-status`. Optional external client: Admin > Apps > Sites > Connected apps > Safi spike > Tools on, then `claude mcp add --transport http safi-spike https://mcp.atlassian.com/forge/<appId>` and `/mcp` to sign in.
- [x] **Eligibility result:** paste the `forge eligibility` output here (Runs on Atlassian yes / no and why). Watch for the known Forge SQL note.

Result notes. Browser test by Eddy on 2026-11-14, on a phone browser in desktop mode, on one-atlas-huex.atlassian.net with safi-spike 2.1.0.

- Forge panels do not render in the Jira native mobile app; use a desktop browser (or a phone browser in desktop mode). Added to the JUDGES.md plan in SPEC.md section 10.
- The Rovo Chat header kept the old agent name after the rename; the agent selector shows the new one. Expect the same cache effect after any rename before the demo.
- Still pending: validator blocks a transition (Eddy's PC test), skill listing, MCP tool (now with `read:chat:rovo` present, safi-spike 3.0.0).


| Check | Pass / fail | Notes |
|---|---|---|
| Agent visible | **PASS** (2026-11-14) | "Safi spike agent" in the Rovo Chat agent selector, and its action ran. The chat header still showed the old name "Clearside spike agent" (cached from before the rename) |
| Action invoked (+ where accountId appears) | **PASS** (2026-11-14) | The action reported the invoking user as Eddy Hamez with his accountId, not `unknown`. So the action context carries the invoking user's accountId, as the actor engine assumes |
| Skill listed | Pending | |
| Validator addable | **PASS** (2026-11-14) | "Safi spike hold validator" (function validator) added to the Start Planning transition (To Do to Planning) of the MC workflow in the new workflow editor, with only `read:jira-work` granted |
| Validator blocks | Pending (Eddy's PC test) | |
| SQL write / read | **PASS** (2026-11-14) | Issue panel rendered on MC-8. "Write a SQL row" wrote row #1 and the panel read it back. The agent then reported 1 event on MC-8 created by Eddy, so the panel and the agent's action read the same Forge SQL data |
| MCP tool listed | Pending (Eddy's PC test, on 3.0.0 with `read:chat:rovo`) | |
| Eligibility | Pass (CLI) | `forge eligibility`: eligible for Runs on Atlassian, version 2.0.0 in development; `forge deploy` reported 2.1.0 eligible too. Confirm nothing changes after the remaining checks |
| Upload host | Recorded | `deployment-artifacts-914424261525-us-west-2.s3.us-west-2.amazonaws.com` |

### Prior-contact notice spike (2026-11-15, safi-spike 4.0.0)

- Added to the spike only: a panel section "Prior-contact notice (P00)" and the resolver `notifyPriorContact`. It finds the old contact's account by email (`GET /rest/api/3/user/search`, `read:jira-user`), adds it as a request participant and posts a public comment (`/rest/servicedeskapi/request/{key}/participant` and `/comment`, `write:servicedesk-request`). It runs as the app or as the signed-in user.
- Scopes added to the spike: `read:jira-user`, `write:servicedesk-request`. `forge lint`: one approval (major version, scope change). `forge deploy -e development --non-interactive --approve MAJOR_VERSION_RULE`: deployed **4.0.0**, eligible for Runs on Atlassian. `forge install --upgrade` on one-atlas-huex: "Upgrade complete!".
- Result: **not pursued, Eddy 2026-11-15.** Never run in a browser. The real app does not request `write:servicedesk-request`, and the prior contact is not notified (SPEC.md 2.2 step 13). safi-spike 4.0.0 is left as deployed.

### JSM panel test (2026-11-15, safi-spike 4.1.0)

- Added a minimal `jira:issueContext` module (`spike-issue-context`, `render: native`, title "Safi spike context panel", label "Safi spike", resource `src/frontend/context.jsx`, no resolver). Properties checked against the jira:issueContext manifest reference (`key`, `resource`, `render`, `title`, `label` required; `resolver` optional; no scope listed).
- `forge lint`: no issues, no approval (no new scope). `forge deploy -e development`: **4.1.0**, eligible for Runs on Atlassian. The site was already at the latest version.
- Browser test: PC-SESSION.md P10. Result (2026-11-16, Eddy): starts collapsed on AP-1 (JSM agent view) and on MC-5; once opened, it stays open after a reload, per work item. So it is no better than the issue panel for a first view. Eddy's recommendation: don't add it to Safi. The spike module stays in safi-spike only.

