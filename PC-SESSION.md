# PC session: pending checks and screenshots

For Eddy's next PC session on **https://one-atlas-huex.atlassian.net**, app version **4.10.0** (development). Desktop Chrome, window **1440 wide**, **light theme** unless a step says dark. Save every screenshot in `screenshots/` at the repository root with the file name given (the README links to them). Expected text in quotes is what the screen should show, word for word, except for parts in angle brackets. Record PASS or FAIL with the shown text in [BROWSER-SESSION.md](BROWSER-SESSION.md), results table.

**Open the Safi panel on any work item: the apps icon under the title, then Safi.** The Rovo pane can open blank for up to a minute the first time; wait.

## Part 1: pending checks, in this order

### P00 Prior-contact notice spike (first thing; decides `write:servicedesk-request`)

Tests whether JSM itself can email the contact on file before a change, with no egress. Runs in **safi-spike 4.0.0** only; the real app is unchanged. Before starting, do [JSM-SETUP.md](JSM-SETUP.md) steps 1 to 4 (the JSM space `AP` and the request type).

1. **Make the old contact a customer.** In the AP space, **Customers** > **Add customers** > `eddyhamezz+oldcontact@gmail.com` > add.
   - In your main Gmail inbox (mail to the +oldcontact address arrives there), open the invitation from the help center and finish signing up (set a password).
   - Atlassian's troubleshooting list says a participant needs a verified email.
   - **Screenshot:** `pc-00a-invite-email.png`
2. **Raise a request.** Open the portal (AP space > **Channels** > portal URL) and raise **Change supplier bank details** as yourself, with **Vendor ID** `V-1001` and **New account number** `GB33 BUKB 2020 1555 5555 55`. Note the request key, for example `AP-1`.
3. **Run the spike.** Open the request in Jira (agent view). Open the panel **Safi spike** (the apps icon under the title, then Safi spike). In "Old contact's email", type `eddyhamezz+oldcontact@gmail.com` and press **Notify as the app**.
   - **Expect** a JSON box with:
     - `"runAs": "app"`;
     - an `accountId`;
     - a step `user search`, status 200, with one match whose `accountType` is `customer`;
     - a step `add participant`, status 204 or 200;
     - a step `public comment`, status 201.
   - **Screenshot:** `pc-00b-spike-result.png`
4. **If** `add participant` or `public comment` shows 401, 403 or 404:
   - copy the whole JSON;
   - press **Notify as me** and copy that JSON too.

   This tells whether the app itself may do it (Safi would need that) or only a signed-in agent.
5. **On the request in Jira:**
   - **Expect** the old contact listed under **Request participants**, and a comment visible to customers reading "Safi: a change to your payment details was requested on this request. If this was not you, reply to this email."
   - Write down who the comment's author shows as.
6. **In your main Gmail inbox, within about 5 minutes,** expect up to two emails from the site's help center, addressed to `eddyhamezz+oldcontact@gmail.com`:
   - **"Participant added":** you were added to the request `<key>` Change supplier bank details;
   - **"Public comment added":** containing exactly "Safi: a change to your payment details was requested on this request. If this was not you, reply to this email."

   UNVERIFIED: the exact subject lines, the sender address, and whether JSM sends these for a comment written by an app.
   - **Screenshot:** `pc-00c-notice-email.png`, the email with its sender, subject and body visible.
7. **Optional:** reply to the notice email with "This was not me". Write down whether the reply appears as a comment on the request (needs the email channel to be on; UNVERIFIED).
- **Fail if:** no email arrives within 15 minutes (check spam). Record the step statuses and which, if any, email arrived.
- **Tell Claude:** the JSON from steps 3 and 4, the comment author, each email's subject and sender, and whether the reply in step 7 came through.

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
