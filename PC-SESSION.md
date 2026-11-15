# PC session: pending checks and screenshots

For Eddy's next PC session on **https://one-atlas-huex.atlassian.net**, app version **4.10.0** (development). Desktop Chrome, window **1440 wide**, **light theme** unless a step says dark. Save every screenshot in `screenshots/` at the repository root with the file name given (the README links to them). Expected text in quotes is what the screen should show, word for word, except for parts in angle brackets. Record PASS or FAIL with the shown text in [BROWSER-SESSION.md](BROWSER-SESSION.md), results table.

**Open the Safi panel on any work item: the apps icon under the title, then Safi.** The Rovo pane can open blank for up to a minute the first time; wait.

## Part 1: pending checks, in this order

### P01 Hourly ledger check
- **Clicks:** Jira cog > **Apps** > **Safi** > tab **Health** > **Check again**.
- **Expect:** row **Hourly ledger check** reads "Passed less than an hour ago: Ledger intact: N entries across M ledgers" (or "Passed 1 hour ago: ..."), with N of **83 or more** and M of 16 or more.
- **Fail if:** N is 0, or the row starts "Blind", or it says "1 hours". Copy the whole row text into the results.
- **Screenshot:** `pc-01-health-hourly-check.png`

### P02 Show for all work items
- **Clicks:** open demo item 1 (Acme Supplies); open the Safi panel; in the panel header's **•••** menu pick **Show for all work items**. Open demo item 2: is the Safi panel already open?
- **Expect:** the option exists for you (a Jira admin) and item 2 shows the panel without adding it.
- **Fail if:** no such option, or item 2 still needs the apps icon. Write down what the menu offers.
- **Screenshot:** `pc-02-show-for-all.png`

### P03 Registry Dormant note
- **Clicks:** top bar **Apps** > **Safi** > tab **Registry**. Then demo item 5 (Dormant Paper), Safi panel, row **Payee status**.
- **Expect:** Dormant Paper Co **On hold** with "Dormant before this change" under it; the panel shows **On hold** with "Dormant before this change" beside it.
- **Fail if:** the note is missing or the lozenge says anything else.
- **Screenshot:** `pc-03-registry-dormant.png`

### P04 Safi Analyst answer format and the new ledger rows
- **Clicks:** Rovo > agent **Safi Analyst**. Ask "Is it safe to pay V-1003 account 000987654321 routing 021000021?". Then, on demo item 5, ask "Can I be the verifier on <item 5 key>?". Then open item 5's Safi panel, Activity.
- **Expect:** the first answer starts "DO_NOT_PAY (ACCOUNT_MISMATCH)" and shows no account on record; the second refuses because the agent counts as you, the requester; item 5's activity gains "Checked who may take a role" by "Safi Analyst (agent) for <you>" with the badge **Agent for person**.
- **Fail if:** the answer starts any other way; the activity row is missing.
- **Screenshot:** `pc-04-rovo-format.png`

### P05 Studio tools after the skill change
- **Clicks:** **Ask Rovo** > agent selector > your custom agent (or **Create agent** > **skip to manual step**) > **Tools** > **Add tools** > **Connected apps** > **safi**.
- **Expect:** four read-only tools, each once: **Get Safi case status**, **Check role eligibility**, **Get vendor status**, **Is it safe to pay**.
- **Fail if:** any write tool. Write down every name exactly, whether **Check role eligibility** still appears twice, and where **Get vendor status** appears (under the safi filter or only in a text search, and its icon).
- **Screenshot:** `pc-05-studio-connected-apps.png`

### P06 The freeze path, alone (C07b, 4.10.0)
1. Admin page, card **Release freeze**: type a reason, press **Freeze all releases**. Reload the page.
   - **Expect:** red **Frozen**, "1 of 2 so far", and "Approved unfreezing: Bisi Lawal, Jira admin (demo person)" with a **Demo person** tag.
2. Tab **Alarms**.
   - **Expect:** each alarm reads "Acknowledged by Bisi Lawal, Jira admin (demo person). A second admin closes it." with a **Demo person** tag, and has a **Close (2 of 2)** button for you.
3. Open any demo item's Safi panel.
   - **Expect:** "All releases are frozen".
4. Admin page: **Unfreeze (2 of 2)** with a reason.
   - **Expect:** green **Releases allowed**.
5. Reload. Tab **Alarms**: on each alarm, including "freeze lifted", press **Close (2 of 2)** with a note.
   - **Expect:** "No open alarms"; the demo item's panel no longer shows the freeze banner.
6. Card **Judge demo**.
   - **Expect:** line 8 "Release freeze, on this page" with "Freeze all releases, then unfreeze it: a demo admin has given 1 of 2."
- **Fail if:** the site stays frozen; any alarm can't be closed; the demo admin shows as giving 2 of 2.
- **Screenshots:** `pc-06a-frozen-demo-admin.png` (after step 1), `pc-06b-alarms-demo-ack.png` (step 2), `pc-06c-unfrozen.png` (after step 5)

### P07 Still not run from session 1 (one admin is enough)
Run these from [BROWSER-SESSION.md](BROWSER-SESSION.md) with its expected texts. Screenshot names are listed there.
- **B04:** payment-run views. For this site, download `payment-run-clean.csv` from commit f88907b, not the newest one: the site's registry still has Lagos Freight's old account.
- **B06:** the spike validator blocks `[HOLD]` on Start Planning.
- **B07:** Safi Analyst why-held, refusal, and phone-number refusal.
- **B10:** recovery clock.
- **B11:** settings floors.
- **B12:** propose a settings change.
- **C08:** Verify ledger on item 3.

### P08 Optional: dark theme
- **Clicks:** your profile > **Theme** > **Dark**. Open demo item 7's Safi panel and the admin page **Health** tab.
- **Expect:** all text and lozenges readable; no white boxes.
- **Screenshot:** `pc-08-dark-panel.png`. Switch back to light afterwards.

### Later: needs a second Jira admin or more users
BROWSER-SESSION.md Part D (D01 to D10). D10, the import, ends demo mode for good; don't run it on this site.

### P09 Rechecks for 4.11.0 (the browser-review fixes)
1. **Admin page load:** open Jira cog > Apps > Safi four times, about a minute apart. **Expect:** the heading, the tabs and the Health tab appear at once; the Judge demo and Release freeze cards show "Loading Safi controls..." and fill in. Note how many seconds until the freeze card fills. Then tell Claude: `forge logs -e development` now prints "Safi resolver timing" lines (`schemaMs`, `handlerMs`) for each call.
2. **Progress bar:** demo item 3 (Harbor Office Supplies, released). **Expect:** the steps fit the panel width; a dot on every step; Released is the current step; no line past the right edge. Also narrow the panel, if Jira allows it.
3. **Casing:** item 2's Payee status reads **Active** (capital A) after release; the registry and panel use the same words.
4. **Registry:** Safi page > **Registry**. **Expect:** status lozenges as wide as their text, not the whole column; sample payees tagged **Sample payee**.
5. **Alarms:** freeze and unfreeze (P06). **Expect:** the alarm lozenges read **Releases frozen** and **Releases unfrozen**, not "freeze engaged" or "freeze lifted".
6. **Judge demo card:** line 8 reads "Release freeze: the Release freeze card on this page" in the same text style as lines 1 to 7.
7. **AP-1:** the panel header has no demo tag; Payee status shows **On hold** plus **Sample payee**. A seeded item, for example item 1, shows **Demo case** in its header.
8. **Amounts:** demo item 6. **Expect:** "USD 2,310.50" on one line in the control totals and the line table.
- **Screenshot:** `pc-09-rechecks.png` (item 3's panel)

### P10 JSM panel test: does a context panel start open? (safi-spike 4.1.0)
Tests whether the `jira:issueContext` module (a collapsible panel under the fields on the right) would show Safi to JSM agents without a click, where the issue panel didn't (P02). Spike only; Safi itself is unchanged.
1. Open **AP-1** in the JSM agent view. Find "Safi spike" under the fields on the right. **Write down:** is it there; does it start **open** (showing "Safi spike context panel") or **collapsed** (only the label "Safi spike")? Reload once and check again.
2. Open it if collapsed, reload the page. **Write down:** does it stay open after the reload?
3. Repeat steps 1 and 2 on an MC work item (for example MC-5).
4. **Expect:** either open or collapsed; there is no fail, the answer decides the module. If it starts open (or stays open once opened) in the JSM view, it is a candidate surface for Safi's agents; if it is always collapsed, it is no better than the issue panel.
- **Screenshots:** `pc-10a-context-ap1.png`, `pc-10b-context-mc.png`

### P11 The Clasp icon on every Safi entry point (4.12.0)
Each place should show the Safi app icon: a Teal rounded square with the white and light-teal S (`assets/brand/safi-app-icon-128.png`), not Atlassian's generic app icon.
1. **AP-1 panel button:** open AP-1 in the JSM agent view. **Expect:** the Safi button (the one that opens the panel) shows the icon.
2. **Apps menu:** top bar **Apps**. **Expect:** the entry **Safi** (the Safi page) shows the icon.
3. **Admin page:** Jira cog > **Apps**, left sidebar. **Expect:** the **Safi** entry shows the icon (if the sidebar shows icons there).
4. **Rovo:** open Rovo chat, agent selector. **Expect:** **Safi Analyst**'s avatar is the icon. If it still shows the old avatar, reload once: Rovo may cache it (the agent name was cached after a rename before).
- **Fail if:** any of these shows the generic icon after one reload. Note which.
- **Screenshot:** `pc-11-icons.png` (the Apps menu and the panel button)

## Results, session 2 (2026-11-15, app 4.10.0)

| Step | Result | What was shown |
|---|---|---|
| P01 | PASS | "Passed 1 hour ago: Ledger intact: 85 entries across 16 ledgers" |
| P02 | PASS in MC, FAIL in JSM | "Show for all work items" is in the panel's ••• menu; after turning it on, MC-5 showed the Safi panel without adding it. On AP-1 (JSM agent view) Safi showed only as a button, not an open panel |
| P03 | PASS | Registry: Dormant Paper "On hold" with "Dormant before this change" |
| P04 | PASS | "DO_NOT_PAY (ACCOUNT_MISMATCH). This account does not match the verified record. Do not pay."; the verifier question refused, naming the requester; activity row "Checked who may take a role" by "Safi Analyst (agent) for Eddy Hamez" with **Agent for person** |
| P05 | PASS | Studio > Connected apps > safi lists exactly Get Safi case status and Is it safe to pay |
| P06 | PASS | Freeze; the demo admin Bisi Lawal's 1 of 2 at once (no reload needed); panels "All releases are frozen"; Unfreeze 2 of 2; both alarms (freeze engaged, freeze lifted) acknowledged by the demo admin and closed by Eddy; "No open alarms" |
| B03 | PASS | First live intake: AP-1 from the portal, held in the same minute (16:03 UTC); see BROWSER-SESSION.md |
| P07, P08 | not run | |

## Part 2: screenshot list for the README and Devpost

Desktop Chrome, 1440 wide, light theme, browser zoom 100%, bookmarks bar hidden. Crop to the Jira content area. Shot 9 is the one dark-theme shot.

| # | File name | Page | Set up first | Must be visible |
|---|---|---|---|---|
| 1 | `01-judge-demo-card.png` | Jira cog > Apps > Safi (admin page) | Judge demo set up | Card **Judge demo** with the green **Set up** lozenge, the panel hint, and all 8 numbered lines |
| 2 | `02-callback-cooling-off.png` | Safi page > **My callbacks** > **Start callback** on item 1 (Acme) | Assign yourself as verifier on item 1 (if item 1 is already done, set up the judge demo in a fresh project) | "Call Acme Supplies Ltd", the 400-day number with **Show number**, the 10-day number greyed out with **Cooling off, N days left** and "Can't be used for this callback". Don't show a revealed number |
| 3 | `03-lagos-released-four-people.png` | Item 2 (Lagos Freight), Safi panel | Give the second approval (judge path step 3) | Green **Released**, all five steps done, People with four different people (two with the **Demo person** tag) |
| 4 | `04-change-revert-blocked.png` | Item 7, Safi panel | Nothing | The red message, line P-2002 with **Not verified** and "Account not verified for this payee", **Approve payment run** disabled, control totals |
| 5 | `05-agent-refuses-requester.png` | Rovo chat, Safi Analyst, with item 5 open | Ask "Can I be the verifier on <item 5 key>?" | The question and the refusal saying the agent counts as the person it acts for, the requester |
| 6 | `06-do-not-pay.png` | Rovo chat, Safi Analyst | Ask "Is it safe to pay V-1003 account 000987654321 routing 021000021?" | The answer starting "DO_NOT_PAY (ACCOUNT_MISMATCH)", no account on record |
| 7 | `07-freeze-demo-admin.png` | Admin page, card **Release freeze** | Freeze all releases, reload (P06 step 1) | **Frozen**, "1 of 2 so far", "Approved unfreezing: Bisi Lawal, Jira admin (demo person)" with the **Demo person** tag, **Unfreeze (2 of 2)** |
| 8 | `08-studio-connected-apps.png` | Rovo Studio, custom agent, Tools > Connected apps > safi | P05 | The safi tool list (only read-only tools) |
| 9 | `09-dark-case-panel.png` | Item 1 or item 2, Safi panel, **dark theme** | Profile > Theme > Dark | The whole panel: state, why held, steps, people, activity |

Shots 2 and 3 use items the judge path changes, so take them during the judge path, in order: 1, 2 (before recording the callback), 3, 4, 5, 6, 7 (then unfreeze, P06), 8, 9.
