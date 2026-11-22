# Production deploy and install link

**Status (2026-11-17):** production is deployed and installed on the demo site, and **Distribution sharing is on** (section 3 done; see the run log below).

## Run log, 2026-11-16 (Eddy's approval of the production deploy)

- From `app/` on `main`: `npm ci`; `npm test` 353 of 353 pass; `forge lint` "No issues found."
- `forge variables list -e production`: `SAFI_HASH_SALT` listed, encrypted; the CLI notes "the values of encrypted variables are shown as ****" (resolves the UNVERIFIED in section 2).
- `forge deploy -e production --non-interactive`: "Deployed safi to the production environment." Production version **2.0.0**, eligible for Runs on Atlassian. The CLI also said "We've detected new scopes or egress URLs in your app", as expected for the first production deploy; the manifest still holds exactly the five scopes below and no egress.
- `forge eligibility -e production`: eligible for Runs on Atlassian.
- `forge install -e production -s one-atlas-huex.atlassian.net -p jira --non-interactive` (no `--confirm-scopes`): listed exactly `read:jira-work`, `write:jira-work`, `read:jira-user`, `read:servicedesk-request`, `read:chat:rovo`, then "Install in Jira complete!"
- `forge install list`: production installation `152e5205-970c-43ed-af49-c7c7bb366a41` (version 2) and the development installation `1d2aefe9-09bf-4a49-91e7-dfe71839842e` (version 4), both on one-atlas-huex, both "Up-to-date". A site can hold both environments at once (seen here; not stated in the docs).
- The production install has its own Forge SQL database, so it starts empty: no demo data until **Set up judge demo** is pressed there.
- Distribution sharing: **not** turned on.

## Run log, 2026-11-16 (later): production 2.1.0, the MCP caller label

- `npm test` 363 of 363 pass; `forge lint` "No issues found."
- `forge deploy -e development --non-interactive`: development **4.14.0**.
- `forge deploy -e production --non-interactive`: "Deployed safi to the production environment." Production **2.1.0** (minor), eligible for Runs on Atlassian. No "new scopes or egress URLs" notice this time. `git diff` of `manifest.yml` changes no permission or scope line; the five scopes are unchanged.
- `forge install list`: production installation `152e5205-...` major version 2, "Up-to-date", with no reinstall or upgrade needed.
- The production admin page was **not** opened (Eddy: it stays unopened until Claude in Chrome's cold check). Every command was checked against the Forge CLI 15.1.0 `--help` in this workspace; every console step against developer.atlassian.com (sources at the end), read on 2026-11-15. UNVERIFIED marks what the docs don't state.

## 0. Before anything: the frozen scopes

`app/manifest.yml` `permissions.scopes` today:

| Scope | In SPEC.md 6.3 | Used by |
|---|---|---|
| `read:jira-work` | yes | triggers, issue reads, attachments, project search |
| `write:jira-work` | yes | comments, moving runs back, judge demo work items and attachments |
| `read:jira-user` | yes | user lookup, group membership, the group picker |
| `read:servicedesk-request` | yes | JSM request form fields |
| `read:chat:rovo` | yes | Rovo Studio agents can use Safi's read-only actions (`rovo:mcp`) |
| `write:servicedesk-request` | **not requested** (Eddy, 2026-11-15) | nothing: the prior-contact notice is not pursued |
| `storage:app` | no (dropped 2026-11-15) | not needed: Safi uses Forge SQL only; no `@forge/kvs` import in `app/src` |

**They match.** The frozen list is the five scopes in the manifest (SPEC.md 6.3, Eddy 2026-11-15), so **no scope decision blocks the production deploy**. Never add a scope after the install link is shared (CLAUDE.md).

## 1. What differs between development and production

| Thing | Development (today) | Production | How to set it in production |
|---|---|---|---|
| `SAFI_HASH_SALT` (HMAC key version 1) | set, encrypted | set, encrypted (by Eddy before the first production deploy; Safi refuses to hash anything without it) | Eddy only, on his own machine: JUDGES.md "Setting the production hash key" (generate with `openssl rand`, keep the offline copy, `forge variables set --encrypt -e production SAFI_HASH_SALT "$SAFI_KEY"`, `unset SAFI_KEY`). Never pasted into chat or a file in the repository |
| `SAFI_HASH_KEY_VERSION` | not set (defaults to 1) | leave unset | nothing |
| Variables in general | per environment | separate values per environment, and "the change won't take effect in your app until you redeploy" (VERIFIED) | set before the first production deploy, or redeploy after |
| Data (Forge SQL) | the demo site's database | one database per installation; a fresh install starts empty | nothing; migrations run on first use and hourly |
| Demo mode | on (demo data loaded) | off on a fresh install, but **available**: the registry is empty, so a judge's **Set up judge demo** turns it on | nothing; it ends for good after a real import |
| Demo groups | seeded on the demo site | none until the judge presses **Set up judge demo** | nothing |
| Scheduled trigger (hourly ledger check) | runs for the dev install | runs for each production installation | nothing (UNVERIFIED: first run timing after install) |
| Version | development 4.13.0 | production 2.0.0 (2026-11-16) | `forge deploy -e production` |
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

## Run log, 2026-11-17: uninstalls, then production 2.2.0 (six fixes from the production check)

- `forge install list` before: safi production `152e5205-970c-43ed-af49-c7c7bb366a41` (major version 2) and safi development `1d2aefe9-09bf-4a49-91e7-dfe71839842e` (version 4); safi-spike development `c7cd077b-92e9-4ee9-a03b-cef616a71eef`.
- `forge uninstall -i 1d2aefe9-09bf-4a49-91e7-dfe71839842e`: "Uninstalled from the development environment in Jira on one-atlas-huex.atlassian.net." The same for safi-spike, `-i c7cd077b-92e9-4ee9-a03b-cef616a71eef`.
- `forge install list` after: safi production `152e5205-...` only, "Up-to-date". safi-spike: "The app is not installed anywhere."
- `npm test` 369 of 369 pass; `forge lint` "No issues found."; plants P165 to P170 all caught.
- `forge deploy -e development --non-interactive`: development **4.15.0** (no development install, so it isn't on the site).
- `forge deploy -e production --non-interactive`: production **2.2.0**, eligible for Runs on Atlassian, no scope notice; `manifest.yml` unchanged since 2.1.0. The production install is still major version 2, "Up-to-date".
- The production admin page was not opened.


## Run log, 2026-11-17: production 2.3.0 (agent icon PNG, Registry last check)

- `npm test` 371 of 371 pass; `forge lint` "No issues found."; plants P171 (agent icon back to the SVG) and P172 (first check instead of the latest) caught.
- `manifest.yml` diff: only `safi-analyst` `icon` changed, to `resource:brand;safi-app-icon-256.png` (a 256 x 256 PNG). No scope or permission line changed.
- `forge deploy -e production --non-interactive`: production **2.3.0**, eligible for Runs on Atlassian, no scope notice. Development not redeployed (no development install).

## Run log, 2026-11-17: production 2.4.0 (judge item 8, the request that talks to AI)

- `npm test` 378 of 378 pass; `forge lint` "No issues found."; plants P173 to P178 caught (P174 re-planted as a state change after the first version, extra parsed keys, turned out not to be a bug: only fixed fields are stored).
- `manifest.yml` unchanged. `forge deploy -e production --non-interactive`: production **2.4.0**, eligible for Runs on Atlassian, no scope notice.

## Run log, 2026-11-17: production 2.5.0 (tamper drill)

- `npm test` 390 of 390 pass; `forge lint` "No issues found."; plants P179 to P190 caught.
- Four new tables (`drill_ledger`, `drill_anchor_meta`, `drill_anchor_log`, `drill_case_heads`) are created by migrations on the first load after deploy. UNVERIFIED on TiDB until the self-test (12 of 12, PC-SESSION P14 step 1).
- `manifest.yml` unchanged. `forge deploy -e production --non-interactive`: production **2.5.0**, eligible for Runs on Atlassian, no scope notice.

## Run log, 2026-11-17: production 2.6.0 (attack drills card)

- `npm test` 398 of 398 pass; `forge lint` "No issues found."; plants P191 to P197 caught (P192 after the test was moved to item 5, where the drill reads).
- `manifest.yml` unchanged. `forge deploy -e production --non-interactive`: production **2.6.0**, eligible for Runs on Atlassian, no scope notice.

## Run log, 2026-11-17: production 2.7.0 (first-click forms and four small fixes)

- `npm test` 404 of 404 pass; `forge lint` "No issues found."; plants P198 to P205 caught.
- `manifest.yml` unchanged. `forge deploy -e production --non-interactive`: production **2.7.0**, eligible for Runs on Atlassian, no scope notice.

## Run log, 2026-11-17: production 2.8.0 (attack drills card layout)

- `npm test` 405 of 405 pass; `forge lint` "No issues found."; plants P206 to P208 caught.
- `manifest.yml` unchanged. `forge deploy -e production --non-interactive`: production **2.8.0**, eligible for Runs on Atlassian, no scope notice.

## Run log, 2026-11-17: production 2.9.0 (attack drills card spacing)

- `npm test` 405 of 405 pass; `forge lint` "No issues found."; plants P209 and P210 caught.
- `manifest.yml` unchanged. `forge deploy -e production --non-interactive`: production **2.9.0**, eligible for Runs on Atlassian, no scope notice.

## Run log, 2026-11-17: production 2.10.0 (agent identity experiment, action names)

- `npm test` 408 of 408 pass; `forge lint` "No issues found."; plants P211 (log a value) and P212 (log on an MCP function) caught.
- `manifest.yml`: only the four Safi Analyst action names changed, to "For Safi Analyst: ...". `forge deploy -e production --non-interactive`: production **2.10.0**, eligible for Runs on Atlassian, no scope notice; the installation stays "Up-to-date".
- Temporary: the four action functions log field names only (`Safi action field names`); remove once read.

## Sharing turned on, 17 November 2026 (Eddy)

- **Distribution:** "Sharing with anyone", Atlassian app **Jira**.
- **Form details:** company "Independent developer"; support contact eddyhamezz@gmail.com; privacy policy https://gist.github.com/UEddy/60d292cdd5de1313266116ba6fa53754 (a secret gist, readable by anyone with the link); personal data "Yes".
- **Installation link:** in README.md ("Try it in 5 minutes"), JUDGES.md ("Start here", step 6) and DEVPOST.md ("Links"). **Generate new link** in the console disables this one for good (VERIFIED, "This disables the previous installation link"; "This action can't be undone"), so don't press it before judging ends.

**Standing rules from now on (Eddy):**
1. **No new scopes.** Permission changes "remain subject to admin approval", and until then an installation keeps "its previously approved permission set" (VERIFIED, Distribute your apps).
2. **No major version deploys.** "By default, a new major version won't be applied to a site until its admin consents to the upgrade" (VERIFIED, Versions). Minor versions are fine: "Forge automatically updates all installed apps to the latest minor version of their major version" (VERIFIED). Before each production deploy, check the manifest diff has no permission change; after it, check `forge install list` still shows major version 2 "Up-to-date".

**Which version does the link install?**
- **Existing installations:** move to every new minor version of major 2 by themselves (VERIFIED, quoted above).
- **New installations:** get the environment's "default version used for new installs". Only a backported minor version changes that default; Safi has none. In practice, the newest production 2.x version.
- **UNVERIFIED:** whether the link itself is tied to the version deployed when it was generated. Neither "Distribute your apps" nor "Versions" says so. The docs suggest it isn't: you may "copy the installation link from the developer console and send it to them again", and nothing says a deploy changes or retires the link. Check on the clean-site rehearsal: install from the link, then compare the version shown in `forge install list` with the latest production version.
- **Sources:** https://developer.atlassian.com/platform/forge/distribute-your-apps/ and https://developer.atlassian.com/platform/forge/versions/ (read 2026-11-17).


## Run log, 2026-11-17: production 2.11.0 (truthful agent labels; experiment removed)

- `npm test` 409 of 409 pass; `forge lint` "No issues found."; plants P215 to P220 caught.
- Standing-rule checks: `manifest.yml` unchanged (no permission change); `forge deploy -e production --non-interactive`: production **2.11.0**, eligible for Runs on Atlassian, no scope notice; `forge install list`: production major version **2**, "Up-to-date".
- Also ships the reserved and invalid demo phone numbers (commit 3d6550a). The field-name logging from 2.10.0 is removed.

## Run log, 2026-11-20: production 2.12.0 (Try again on the Safi page; diagnostics)

- `npm test` 418 of 418 pass; `forge lint` "No issues found."; plants P221 to P227 caught.
- Standing-rule check before: `manifest.yml` unchanged (0 changed lines, no permission change); `forge install list`: production major version 2, "Up-to-date".
- `forge deploy -e production --non-interactive`: production **2.12.0**, eligible for Runs on Atlassian, no scope notice.
- Standing-rule check after: `forge install list`: production major version **2**, "Up-to-date".

## App name (F4, Eddy, 2026-11-20)

The install screen shows the app name in lower case, "safi". Leave it until judging ends.
- **Why:** the developer docs say only that the console app name "can be changed in Settings". They don't say whether a rename changes the shared installation link or affects existing installations (UNVERIFIED; PC-SESSION.md session 11).
- **Never rename with `forge register`:** it gives the app a new id and disconnects environments, variables and storage.


## Run log, 2026-11-22: production 2.22.0 (UI fixes from the third re-score)

- `npm test` 511 of 511 pass; `forge lint` "No issues found."; plants P269 to P272 caught (each restored).
- Standing-rule check before: `manifest.yml` unchanged since 64f603b (2026-11-17), so no permission change; both installations (one-atlas-huex, safi-judge-test) major version 2, "Up-to-date".
- `forge deploy -e production --non-interactive`: "Deployed safi to the production environment."; production **2.22.0**, eligible for Runs on Atlassian, no scope notice.
- Standing-rule check after: both installations major version **2**, "Up-to-date".
- Why: third independent re-score (RUBRIC.md). "1 day" instead of "1 days" everywhere; "(demo history)" only on seeded accounts or ones a demo case verified; a closed case whose payee stays on hold says "Still held: N other open case(s) for this payee"; the stepper labels a held case's current step "Callback" and fills the line into the current step only as work in it is done. Not yet seen in the browser.

## Run log, 2026-11-22: production 2.21.0 (judge time: about 5 to 6 minutes)

- `npm test` 507 of 507 pass; `forge lint` "No issues found."; plant P268 caught (restored).
- Standing-rule check before: `manifest.yml` unchanged since 64f603b (2026-11-17), so no permission change; both installations (one-atlas-huex, safi-judge-test) major version 2, "Up-to-date".
- `forge deploy -e production --non-interactive`: "Deployed safi to the production environment."; production **2.21.0**, eligible for Runs on Atlassian, no scope notice. Planned as 2.20.1: Forge numbers each deploy itself (the minor goes up), so it is 2.21.0.
- Standing-rule check after: both installations major version **2**, "Up-to-date".
- Why: Eddy, 2026-11-22. The judge path hasn't been timed on a fresh site, so the admin page's Judge demo card and the callback screen's "Judging Safi?" note say "about 5 to 6 minutes" (were "under 5 minutes"), as README, DEVPOST and JUDGES now do.

## Run log, 2026-11-22: production 2.20.0 (role check outcome in the case Activity)

- `npm test` 504 of 504 pass; `forge lint` "No issues found."; plants P265 to P267 caught (each restored).
- Standing-rule check before: `manifest.yml` unchanged since 64f603b (2026-11-17, before 2.19.0), so no permission change; both installations (one-atlas-huex, safi-judge-test) major version 2, "Up-to-date".
- `forge deploy -e production --non-interactive`: "Deployed safi to the production environment."; production **2.20.0**, eligible for Runs on Atlassian, no scope notice.
- Standing-rule check after: both installations major version **2**, "Up-to-date".
- Why: Eddy, 2026-11-22. A "Checked who may take a role" row by an agent for a person now shows a red **Refused** lozenge (UI Kit `danger`) and, beside it, the role in words and the person's result, read from the stored ledger entry. Not yet seen in the browser: MC-73's Activity in light and dark themes.

## Run log, 2026-11-21: production 2.19.0 (callback header state, plain-words case status, alarm text follows the freeze)

- `npm test` 498 of 498 pass; `forge lint` "No issues found."; plants P262 to P264 caught (each restored).
- Standing-rule check before: `manifest.yml` unchanged (0 changed lines); both installations (one-atlas-huex, safi-judge-test) major version 2, "Up-to-date".
- `forge deploy -e production --non-interactive`: production **2.19.0**, eligible for Runs on Atlassian, no scope notice.
- Standing-rule check after: both installations major version **2**, "Up-to-date".
- Why: PC-SESSION "Bugs found while recording (2026-11-21)". The agent prompt resource changed (one line); no scope or module change.

## Run log, 2026-11-21: production 2.18.0 (Refresh demo dates)

- `npm test` 493 of 493 pass; `forge lint` "No issues found."; plants P257 to P261 caught (each restored).
- Standing-rule check before: `manifest.yml` unchanged (0 changed lines); both installations (one-atlas-huex, safi-judge-test) major version 2, "Up-to-date".
- `forge deploy -e production --non-interactive` at about 09:37 UTC: production **2.18.0**, eligible for Runs on Atlassian, no scope notice.
- Standing-rule check after: both installations major version **2**, "Up-to-date".
- Why: Acme's planted number, seeded at 10 days on 2026-11-17 05:17 UTC, reached 14 days on 2026-11-21 about 05:17 UTC and became callable. **Refresh demo dates** (Judge demo card; Jira admin, demo mode only) sets the seeded cooling-off contacts back to 10 and 5 days, ledgered on each vendor as a demo action.

## Run log, 2026-11-20: production 2.17.0 (let Forge prompt for the user's permission; "Nothing was changed" once)

- `npm test` 485 of 485 pass; `forge lint` "No issues found."; plants P254 to P256 caught (each restored).
- Standing-rule check before: `manifest.yml` unchanged (0 changed lines); both installations (one-atlas-huex, safi-judge-test) major version 2, "Up-to-date".
- `forge deploy -e production --non-interactive` at about 18:24 UTC: production **2.17.0**, eligible for Runs on Atlassian, no scope notice.
- Standing-rule check after: both installations major version **2**, "Up-to-date".
- Why: PC-SESSION "Incident during recording, part 2" (`NEEDS_AUTHENTICATION_ERR` swallowed by Safi's resolvers and the browse check).

## Run log, 2026-11-20: production 2.16.0 (writes Safi didn't confirm: say so and check, never "Nothing was changed")

- `npm test` 478 of 478 pass; `forge lint` "No issues found."; plants P250 to P253 caught (each restored).
- Standing-rule check before: `manifest.yml` unchanged (0 changed lines); both installations (one-atlas-huex, safi-judge-test) major version 2, "Up-to-date".
- `forge deploy -e production --non-interactive`: production **2.16.0**, eligible for Runs on Atlassian, no scope notice.
- Standing-rule check after: both installations major version **2**, "Up-to-date".
- Why: PC-SESSION "Incident during recording" (AP-2, 17:54 UTC). Front end only (`frontend/readRetry.js` and the four screens); no server change.

## Run log, 2026-11-20: production 2.15.0 (threat-model build: F5, H3, H1, H6, G3, A5, E1, G1)

- `npm test` 469 of 469 pass; `forge lint` "No issues found."; plants P236 to P248 caught (each restored).
- E1: `app/.npmrc` `ignore-scripts=true`. A clean `npm ci` worked; the only install script in the lockfile (iframe-resizer postinstall, a banner) did not run; tests, lint and this deploy all worked with it.
- Standing-rule check before: `manifest.yml` unchanged (0 changed lines); both installations (one-atlas-huex, safi-judge-test) major version 2, "Up-to-date".
- `forge deploy -e production --non-interactive`: production **2.15.0**, eligible for Runs on Atlassian, no scope notice.
- Standing-rule check after: both installations major version **2**, "Up-to-date".
- Log lines change shape from this release (`platform/logLine.js`): no message text; the hourly line keeps ok, frozen and overdue recoveries, and the counts line keeps the row counts.
- `npm audit` (E2, process only): 13 findings (5 moderate, 8 high) in the dependency tree, unchanged by this release; not acted on.

## Run log, 2026-11-20: production 2.14.0 (F2 server fix, read error copy)

- `npm test` 431 of 431 pass; `forge lint` "No issues found."; plants P233, P234 (error copy) and P235 (no wait) caught.
- Standing-rule check before: `manifest.yml` unchanged (0 changed lines); both installations (one-atlas-huex, safi-judge-test) major version 2, "Up-to-date".
- `forge deploy -e production --non-interactive`: production **2.14.0**, eligible for Runs on Atlassian, no scope notice.
- Standing-rule check after: both installations major version **2**, "Up-to-date".
- In this release: the schema gate waits for another migration run (poll every 2 s, up to 18 s, then one more run; fails closed), and read errors print "Safi couldn't be reached." and end with a full stop.

## Run log, 2026-11-20: production 2.13.0 (fresh-site fixes F2 client, F3, F5)

- `npm test` 424 of 424 pass; `forge lint` "No issues found."; plants P228 to P232 caught.
- Standing-rule check before: `manifest.yml` unchanged (0 changed lines); both installations (one-atlas-huex, safi-judge-test) major version 2, "Up-to-date".
- `forge deploy -e production --non-interactive`: production **2.13.0**, eligible for Runs on Atlassian, no scope notice.
- Standing-rule check after: both installations major version **2**, "Up-to-date".
- Not in this release: F2's server-side migration retry (held for Eddy; the decided 2 s x 3 retry fails a realistic race in simulation).
