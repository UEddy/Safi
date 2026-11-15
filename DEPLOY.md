# Production deploy and install link (prepared, not done)

**Nothing here has been run.** Eddy approves the production deploy at the PC (CLAUDE.md: production deploys and changing distribution are irreversible-class actions). Every command was checked against the Forge CLI 15.1.0 `--help` in this workspace; every console step against developer.atlassian.com (sources at the end), read on 2026-11-15. UNVERIFIED marks what the docs don't state.

## 0. Before anything: the frozen scopes

`app/manifest.yml` `permissions.scopes` today:

| Scope | In SPEC.md 6.3 | Used by |
|---|---|---|
| `read:jira-work` | yes | triggers, issue reads, attachments, project search |
| `write:jira-work` | yes | comments, moving runs back, judge demo work items and attachments |
| `read:jira-user` | yes | user lookup, group membership, the group picker |
| `read:servicedesk-request` | yes | JSM request form fields |
| `read:chat:rovo` | yes | Rovo Studio agents can use Safi's read-only actions (`rovo:mcp`) |
| `write:servicedesk-request` | **pending** | prior-contact notice; Eddy decides after the Nov 19 spike |
| `storage:app` | no (dropped 2026-11-15) | not needed: Safi uses Forge SQL only; no `@forge/kvs` import in `app/src` |

**They match**, except for one open decision. **Decide `write:servicedesk-request` before step 2.** Adding a scope after the install link is shared breaks the CLAUDE.md rule, and it makes the next deploy a major version that every installing admin must approve (`forge deploy` asks for `--approve MAJOR_VERSION_RULE`, as seen on 2026-11-14).

## 1. What differs between development and production

| Thing | Development (today) | Production | How to set it in production |
|---|---|---|---|
| `SAFI_HASH_SALT` (HMAC key version 1) | set, encrypted | **not set**; Safi refuses to hash anything without it (fail closed) | Eddy only, on his own machine: JUDGES.md "Setting the production hash key" (generate with `openssl rand`, keep the offline copy, `forge variables set --encrypt -e production SAFI_HASH_SALT "$SAFI_KEY"`, `unset SAFI_KEY`). Never pasted into chat or a file in the repository |
| `SAFI_HASH_KEY_VERSION` | not set (defaults to 1) | leave unset | nothing |
| Variables in general | per environment | separate values per environment, and "the change won't take effect in your app until you redeploy" (VERIFIED) | set before the first production deploy, or redeploy after |
| Data (Forge SQL) | the demo site's database | one database per installation; a fresh install starts empty | nothing; migrations run on first use and hourly |
| Demo mode | on (demo data loaded) | off on a fresh install, but **available**: the registry is empty, so a judge's **Set up judge demo** turns it on | nothing; it ends for good after a real import |
| Demo groups | seeded on the demo site | none until the judge presses **Set up judge demo** | nothing |
| Scheduled trigger (hourly ledger check) | runs for the dev install | runs for each production installation | nothing (UNVERIFIED: first run timing after install) |
| Version | development 4.10.0 | production starts at its own first version | `forge deploy -e production` |
| App id | the same app (`616c9bcf-d309-4158-981d-807a1d777f8e`) | the same app, production environment | nothing |
| MCP URL for external clients | `https://mcp.atlassian.com/forge/<app id>` | the same URL; which environment it reaches is UNVERIFIED | JUDGES.md MCP section |

## 2. Deploy to production (Eddy, at the PC, after approval)

From `app/` in the repository, on `main`:

```bash
npm ci
npm test                      # expect all tests to pass
forge lint                    # expect "No issues found."
forge variables list -e production   # expect SAFI_HASH_SALT listed; the value must stay hidden
forge deploy -e production --non-interactive
forge eligibility -e production       # expect: eligible for Runs on Atlassian
```

- `forge deploy` "creates a new version in the Forge environment you specified" (VERIFIED). `-e, --environment` and `--non-interactive` are listed in `forge deploy --help`.
- **UNVERIFIED:** whether `forge variables list` masks encrypted values. Check the output shows only names before sharing your screen.

## 3. Turn on sharing and get the install link (developer console)

1. https://developer.atlassian.com/console/myapps/ > **safi** > **Distribution** (left menu).
2. Under **Distribution controls**, select **Edit**. Choose **Sharing** so anyone with the link can install. **Sharing within organization** would limit installs to your organization, so judges couldn't use it.
3. Fill in the app details. Use the full title **Safi: Payment Verification** where a name is asked. UNVERIFIED: the exact fields (the docs don't list them; expect a description, vendor, privacy and support links).
4. Select the target Atlassian app: **Jira** only. Select **Save changes**.
5. Copy the **installation link**. **Generate new link** later disables the old one.

All five steps VERIFIED, except the fields in step 3. Sharing is only possible because the manifest has no licensing block (VERIFIED rule: licensed or Marketplace-submitted apps can't be shared by link).

## 4. Install on a clean site (rehearsal before judges)

1. Create or use a site with no Safi data, for example a second developer site (`forge site provision` was used for the demo site).
2. Open the installation link as an admin of that site. Choose the site and **Jira**, review the permissions, and install (VERIFIED: "The installing user must be an admin of that site").
3. Then follow JUDGES.md exactly as a judge would: Jira settings > Apps > **Safi** > **Set up judge demo** > the eight steps. Record the time.
4. Uninstall afterwards if the site is reused (`forge uninstall`, or the site's Manage apps).

## 5. What a judge sees during install

- An installation screen with information about the app, **including the permissions it requests**, then a choice of site and Atlassian app (VERIFIED, in general terms).
- **UNVERIFIED:**
  - the exact wording of the consent screen;
  - how each of the five scopes is described in plain words;
  - whether a "Runs on Atlassian" badge shows.

  Take a screenshot of the screen during the rehearsal in step 4 and add it to JUDGES.md.
- After install: no Safi panel opens by itself. JUDGES.md "Start here" covers opening it (the apps icon under the title, then Safi) and the admin's **Show for all work items**.

## Sources

- Distribute your apps (sharing, installation link, Distribution controls, who can install, licensing rule): https://developer.atlassian.com/platform/forge/distribute-your-apps/
- Environments and versions (deploy per environment, variables per environment, redeploy after a variable change): https://developer.atlassian.com/platform/forge/environments-and-versions/
- Forge CLI 15.1.0 `forge deploy --help`, `forge variables set --help`, `forge install --help`, `forge eligibility --help` (run in this workspace on 2026-11-15)
