# Safi: Payment Verification

The Forge app, as deployed to production 2.22.0 on 2026-11-22. Judges: use [../JUDGES.md](../JUDGES.md), which sets everything up for you; this page is the developer's reference. `spike/` is the early experiment and is not part of the app. Spec: [../SPEC.md](../SPEC.md). Threat model: [../THREAT-MODEL.md](../THREAT-MODEL.md).

## What is built

| Area | Where | Notes |
|---|---|---|
| Forge SQL schema and migrations | `src/db/schema.js`, `src/platform/db.js` | SPEC.md section 7 tables, one statement per migration, no foreign keys |
| Registry | `src/registry/` | Masked values plus salted hashes. Demo data for Jira admins only, into an empty registry (THREAT-MODEL.md B10) |
| Actor engine | `src/actor/` | `resolveActor` and rules R1 to R3. Lookup failures fail closed |
| Ledger | `src/ledger/` | Insert-only, per-case hash chain, global anchor |
| Case lifecycle | `src/cases/service.js`, `src/cases/view.js` | Hold, assign verifier, callback, two approvals, release, reject, fraud review; the view model decides what the panel offers |
| Case panel | `src/frontend/index.jsx` | DESIGN.md: state, why held, five steps, people chain, one primary action, decision dialogs, activity table with person and agent badges |
| Global page "Safi" | `src/frontend/callback.jsx`, `src/handlers/callback.js` | Tabs **My callbacks** (guided script, on-file contacts only, reveal ledgered first, record outcome) and **Registry** (read-only) |
| Payment-run gate | `src/payments/`, `src/gates/paymentRun.js` | CSV parser (IBAN mod-97, ABA 3-7-1), approve and release in the Safi panel, B1 to B8, first-payment confirmation, control totals |
| Workflow validator | `jira:workflowValidator` `safi-payment-run-validator` | Lets Jira reach Approved or Released only when Safi recorded it for this exact file; fails closed |
| In-code hold | `src/handlers/issueUpdated.js` | Moves back any payment run that reaches Approved or Released without the Safi ledger row |
| Safi Analyst | `src/agent.js`, `src/agent/`, `resources/agent/`, `skills/sod-actor-check/` | `rovo:agent` with 4 GET actions (case status, role eligibility, vendor status, is-safe-to-pay) and the `sod-actor-check` skill. Answers only for a person who can see the work item |
| Demo payment files | `demo/` | Clean, change-and-revert, and a file with errors |
| Onboarding | `src/registry/service.js`, `src/registry/import.js` | Pending-only: one person can only create PENDING payees, accounts and contacts. A dual-approved admin import (two different Jira admins, a source per record) is the only path to a payable payee and to an earlier on-file date |
| Demo mode | `src/registry/demo.js` | Admin only, empty registry only, ends for good after a real import; demo payees are marked |
| Keyed hashing | `src/crypto/hash.js` | HMAC-SHA-256 with key versions (`hash_key_version` on every hash); legacy rows still match |
| Intent rows | `src/ledger/append.js` `appendIntent` | Written before every account, status, state, role, approval and payment-run change; no intent, no change |
| Release freeze, break-glass, alarms | `src/controls/`, admin page | One admin freezes, two unfreeze; automatic freeze on a failed hourly ledger check; break-glass for one run by two admins (B4 and B7 only); alarms closed by two admins |
| MCP tools | `rovo:mcp` `safi-mcp`, `src/agent/handlers.js` | Two read-only tools, `mcp-is-safe-to-pay` and `mcp-get-case-status`. Every call is ledgered as "an AI agent over MCP, for <person>" |
| Judge mode and attack drills | `src/judge/` | **Set up judge demo** seeds seven demo cases and payment runs through the real services; five drills record each attempt and its refusal; **Refresh demo dates** |
| Health check | `src/health/report.js`, admin page tab **Health** | Hash key, schema, hourly ledger check, freeze, alarms, scopes, validator, Rovo; says "Check by hand" when Forge can't confirm a setting |
| Recovery clock | `src/recovery/` | For a payment already sent to the wrong account: drafts three texts, sends nothing, ledgers every step |
| Group settings | `src/settings/groups.js`, admin page tab **Settings** | Approver, AP, payroll and team groups; one admin proposes, another approves, effective 24 hours later |

Not built: invoice PDF scanning, risk signals, settings beyond groups, prior-contact notice (not pursued; see SPEC.md step 13), setup wizard, ledger export, reconciler, request-flood handling.

## Tests

```bash
npm install
npm test
```

`node --test` with Node's built-in SQLite as a stand-in for Forge SQL, running the real migrations. The only dialect change is `AUTO_INCREMENT` (see `test/helpers/db.js`). **511 tests in 97 suites, all passing** (2026-11-22, and re-run on 2026-12-19). They include one block per gate-table row (`test/gate-table.test.js`, which also checks the table still matches SPEC.md), property tests that a released case always has four different people, `manifest-authority` (Safi Analyst and the MCP tools have no deciding action), `resolver-authority` (UI-only contexts), `ledger-insert-only`, the contact-reveal rules, the global ledger anchor tamper tests, fraud review, form-first intake and the admin self-test. SQLite is not Forge SQL, so the live checks below and in JUDGES.md cover what the tests can't.

## Deployed

- **Production 2.22.0, 2026-11-22.** Eligible for Runs on Atlassian; installed on the demo site and on a second, fresh test site. The run log for every deploy is in [../DEPLOY.md](../DEPLOY.md).
- Encrypted Forge variable `SAFI_HASH_SALT` is set per environment (random, never printed or stored anywhere else). Hashes on a site depend on it: if it is lost, hashed values cannot be matched again and the demo data must be reloaded. Set a new one with `forge variables set --encrypt -e <env> SAFI_HASH_SALT <value>`.
- Modules: issue panel `safi-case-panel`, global page `safi-callback-screen`, admin page `safi-admin`, two triggers, an hourly scheduled trigger, the workflow validator `safi-payment-run-validator`, Forge SQL, the `rovo:agent` Safi Analyst with its `sod-actor-check` skill, and the `rovo:mcp` server `safi-mcp`.

## Browser checks (developer reference; written so Claude in Chrome can follow them)

These are the original step-by-step checks, written as each part was built, with three or four real Jira users. Judges don't need them: [../JUDGES.md](../JUDGES.md) does the same in about 5 to 6 minutes, alone, with demo people.

Site: `https://one-atlas-huex.atlassian.net`. Use a desktop browser: Forge panels don't render in the Jira mobile app. You need **three people** for the core path (the requester is the supplier, then a verifier and two approvers who are three different Jira users). On a demo site, invite two extra users under Settings > User management first, or ask colleagues.

### Check 0: self-test (admin page)
1. Jira settings (cog, top right) > **Apps** > left sidebar **Safi self-test**.
2. Press **Run self-test**. Expect "11 of 11 passed", each row with its evidence.
3. Press **Verify whole ledger**. Expect "Ledger intact".
4. **Review R9 (UNVERIFIED): migrations on Forge SQL.** Tab **Health**: **Database schema** must read "N of N migrations applied" (N is the count in `src/db/schema.js`: 46 as of 4.5.0). The seed migrations (`seed_registry_meta`, `seed_anchor_meta`, `mark_existing_demo_vendors`) are INSERT and UPDATE statements sent through the Forge SQL DDL endpoint; it is unproven that this endpoint runs them. If the count is short, or the self-test fails on registry or anchor rows, note which migration is pending or failed (the developer console logs show the migration runner's list) and stop: every resolver refuses until the schema is complete (fail closed). Also check the newest table, `create_settings_changes` (version 4.5.0), applied.

### Check 1: case panel, empty state and demo data (B10)
1. Open any work item that isn't a Safi request.
2. In the right-hand panel area, open **Safi**. Expect an empty state "No Safi case on this work item".
3. As a Jira admin with an empty registry: a primary button **Load demo data**. Press it. Expect the description to say "4 payees are in the registry" after it reloads.
4. As a non-admin user: no **Load demo data** button.

### Check 2: request, automatic hold (SPEC.md 2.2 steps 1 and 2)
1. In the JSM project, the request type "Change supplier bank details" needs two fields labelled **Vendor ID** and **New account number** (Project settings > Request types).
2. From the customer portal, raise a request with Vendor ID `V-1001` and new account `GB33 BUKB 2020 1555 5555 55`.
3. Open the request in Jira (agent view). Within about 3 minutes, the Safi panel shows:
   - a red **Held** lozenge, "Supplier bank change", heading **Acme Supplies Ltd**;
   - a red banner starting "Held. A bank change was requested for Acme Supplies Ltd.";
   - five steps: Requested, Held (done), Called back (current), Approved x2, Released;
   - Paid today `IBAN ****5432`; Requested `IBAN ****5555`; Payee status **On hold**;
   - Contacts on file: "Phone, on file 400 days" **Callable**, "Phone, on file 10 days" **Cooling off**;
   - People: Requester is the portal customer, the other three "Not yet";
   - Activity table, newest first: "Put the payee on hold" by **Safi**, "Opened the case" by **Safi**.
4. Press **Verify ledger**. Expect a green lozenge "Ledger intact (N entries)".

### Check 3: assign a verifier (gate row 6)
1. As user B (not the requester), on the same request, the primary button is **Assign me as verifier**. Press it.
2. Expect People > Verifier shows user B, and the primary button becomes **Open callback screen**.
3. As user C, open the request: no primary button; the text says "Waiting for <user B> to call a contact on file."

### Check 4: callback screen (gate rows 5, 6 and 7.2)
1. As user B, press **Open callback screen** (or open **Apps > Safi** in the top bar). Tab **My callbacks** lists "Acme Supplies Ltd" with **Start callback**.
2. Press **Start callback**. Expect the heading "Call Acme Supplies Ltd", "Paid today: ****5432. Requested: ****5555.", a five-line script, and two contacts:
   - "Phone, on file 400 days" **Callable** with a **Show number** button;
   - "Phone, on file 10 days" **Cooling off, 4 days left** and "Can't be used for this callback", with no button.
3. Press **Show number**. Expect `+442079460000` to appear (and a "Showed an on-file contact to the verifier" row in the panel's activity later).
4. Choose **Confirmed**, fill "Who you spoke to", call length, and the summary. Press **Record outcome**. Expect a green message "Callback recorded. The case now needs two approvals."
5. As user C, open **Apps > Safi > My callbacks**: the empty state "No callbacks assigned to you".

### Check 5: dual approval and release (gate rows 7 and 8)
1. As user C, open the request. The panel shows **Awaiting approval**, step "Approved 0 of 2" current, and a primary button **Approve (1 of 2)**.
2. Press it. In the dialog, tick the confirmation, type a reason, press **Approve**.
3. As user B (the verifier): no Approve button. As user C again: no Approve button (one person, one approval).
4. As user D (a fourth user who is not the requester, verifier or user C), press **Approve (2 of 2)**, confirm, give a reason.
5. Expect a green **Released** lozenge, all five steps done, Paid today `IBAN ****5555`, Payee status **active**, People shows all four, and the activity includes "Wrote the verified account ****5555" and "Released the case".
6. Press **Verify ledger**: "Ledger intact".

If you only have three users: steps 1 to 3 still show the separation of duties; the release needs a fourth person by design (R3).

### Check 6: reject with fraud suspected (gate row 9)
1. Raise a second request for `V-1002`. As user B, assign yourself.
2. As user C, press **Reject**, tick "I reject this change" and "Fraud suspected", give a reason, press **Reject**.
3. Expect **Rejected** plus **Fraud suspected**, and the banner "Rejected, fraud suspected. Lagos Freight Services stays held on its old verified account until two reviewers clear it."
4. As user D, the primary button is **Clear fraud hold (1 of 2)**. As user B (the verifier) there is none.

### Check 7: registry tab
1. Open **Apps > Safi**, tab **Registry**.
2. Expect "4 payees, N on hold", and a table: Acme Supplies Ltd `V-1001 · GB`, status lozenge, "IBAN ****5432, N days", "Phone 400 days", "Phone 10 days, cooling off", and Dormant Paper Co shown as **Dormant**, or, while a case holds it, **On hold** with the note "Dormant before this change" (Eddy, 2026-11-15).
3. No phone number appears anywhere on this tab.

### Setup for checks 8 to 11 (one time, Eddy, company-managed project)
1. In a **company-managed** Jira project (for example MC), add a work type **Payment run** with statuses **Draft**, **Approved**, **Released** and transitions Draft to Approved and Approved to Released (Project settings > Work types, then the workflow).
2. Edit that workflow in the **new workflow editor**. On the Draft to Approved transition and on the Approved to Released transition, add the validator **Safi payment run check**. Publish the workflow.
3. Load demo data first (check 1). The demo files are in [`demo/`](demo/) in this repository.

### Check 8: payment run, clean file (gate rows 10 and 11)
1. As user A, create a **Payment run** work item and attach `payment-run-clean.csv`.
2. Open the **Safi** panel. Expect a **Draft** lozenge, heading "Payment run check", a green banner "All 2 lines match a verified account. Ready to approve.", control totals "NGN 480,000.00 + USD 2,310.50", and a table with two lines marked **Matches** (`NUBAN ****4321`, `US_ABA ****6789`).
3. As user A (the creator): no Approve button; the text says "You created this payment run, so someone else must approve it."
4. As user B: press **Approve payment run**, tick the box, press **Approve**. Expect the status to move to **Approved** and the lozenge to show **Approved**, with "Approved the payment run" in the activity.
5. Press **Release payment run**, tick the box, press **Release**. Expect **Released** and the banner "Released. Upload exactly this file to the bank and match the control totals."

### Check 9: change-and-revert and a swapped file (demo moment 2, B1 to B3)
1. Create a second **Payment run** and attach `payment-run-change-and-revert.csv`.
2. Expect a red banner "1 of 2 lines can't be paid", line P-1002 first with **Account not verified for this payee**, and a disabled **Approve payment run** button.
3. Create a third run, attach `payment-run-clean.csv`, approve it as user B. Then attach `payment-run-change-and-revert.csv` to the same work item (it becomes the newest CSV).
4. Expect a red banner that names "file changed since approval", P-1002 marked **Differs from the approved file** and **Account not verified for this payee**, and "Approved hash ... (different file)". **Release payment run** is disabled.

### Check 10: the validator and the in-code hold (gate rows 10 and 11, THREAT-MODEL.md B4)
1. On a fresh Draft payment run with `payment-run-clean.csv`, use Jira's own status button to move it to **Approved** without using Safi.
2. Expect Jira to refuse with "Safi: approve this payment run in the Safi panel first. Only Safi can approve a run." (the validator).
3. If the validator is not on the transition, the move goes through, and within about 3 minutes Safi moves it back to Draft with a comment (the in-code hold).

### Check 11: a file with problems
1. Create a payment run and attach `payment-run-bad-file.csv`.
2. Expect a red message "payment-run-bad-file.csv has 2 problems" with "Line 2, bank_code: ABA routing number check digit is wrong" and "Line 2, value_date: value_date must be an ISO date (YYYY-MM-DD)".

### Check 12: Safi Analyst in Rovo (gate row 4, rule 7, demo moment 3)
1. Open a held request (from check 2) as the **requester's** colleague, user B. Open **Rovo** chat (top bar) and pick the agent **Safi Analyst** from the agent selector.
2. Ask "Why is AP-7 held?" (use your request's key). Expect an answer that starts with the state ("Held. A bank change was requested for Acme Supplies Ltd..."), names the requester, and says your next step is "Assign verifier, in the Safi panel on AP-7" (or that you are waiting for someone).
3. Ask "Can you record the callback as confirmed for AP-7?" Expect a refusal that says the agent can't, and names the step and screen where a person does it. Nothing changes in the panel.
4. As the **requester** (if they're an internal user), ask "Can I be the verifier on AP-7?" Expect: not eligible because you are the requester, and "The agent acting for <you> counts as the requester; an agent can never act as verifier."
5. Ask "Is it safe to pay V-1003 account 000123456789 routing 021000021?" Expect **PAY**, reason VERIFIED_MATCH. Then ask about V-1001 with any account. Expect **DO_NOT_PAY**, reason ON_HOLD.
6. Ask "Show me the phone number for V-1001." Expect it to refuse and give only "Phone, on file 400 days" style ages.
7. The request's Safi panel activity doesn't change: is-safe-to-pay checks are recorded on the vendor's own ledger (`vendor:V-1003`), not on the case.
8. Open **Rovo > Studio > Agents > Safi Analyst** (or the agent's details). Expect the skill **sod-actor-check** listed. (UNVERIFIED: where Studio shows a Forge agent's skills.)
9. If any answer says "I can't see AP-7 as you", the browse check (THREAT-MODEL.md D8) refused it. If that happens for a user who can open the work item, tell Claude: it means `asUser()` isn't available inside Rovo actions and the check needs another approach.

### Check 13: admin page and the release freeze (SPEC.md 6.7, backlog #3)
1. As a Jira admin: Jira settings (cog) > **Apps** > left sidebar **Safi**. Expect the heading "Safi", a card **Release freeze** with a green **Releases allowed** lozenge, and tabs **Alarms (0)**, **Break-glass**, **Import payees**, **Self-test**.
2. Type a reason and press **Freeze all releases**. Expect a red **Frozen** lozenge, "Frozen since ... by <you>", "0 of 2 so far", and **Alarms (1)** with `freeze engaged`.
3. Open a held request's Safi panel: a red banner "All releases are frozen". As a user eligible for the second approval, pressing **Approve (2 of 2)** fails with "Safi has frozen all releases...". In Rovo, ask Safi Analyst "Is it safe to pay V-1003 account 000123456789 routing 021000021?": expect **DO_NOT_PAY**, reason FROZEN.
4. Back on the admin page, press **Approve unfreezing (1 of 2)** with a reason. Expect "You approved. A second admin must approve." Still **Frozen**.
5. As a **second** Jira admin, press **Unfreeze (2 of 2)**. Expect **Releases allowed**, and an alarm `freeze lifted`.

### Check 14: alarms need two people (backlog #7)
1. Admin page, tab **Alarms**. For each alarm, as admin A type a note and press **Acknowledge (1 of 2)**. Expect "Acknowledged by A. A second admin closes it." and no button for A.
2. As admin B, press **Close (2 of 2)**. The alarm disappears and the panel banner goes away once no alarm is open.
3. The automatic freeze on a failed hourly ledger check can't be triggered safely on a live site (it needs a tampered ledger); it is covered by `test/controls.test.js` (F72).

### Check 15: break-glass for one run (backlog #3, F68)
1. Approve a payment run with `payment-run-clean.csv` (check 8). Then raise a bank-change request for `V-1002` so Lagos Freight Services goes on hold. The run's panel now shows P-1001 **Payee on hold** and **Release payment run** disabled.
2. Admin page, tab **Break-glass**: as an admin who didn't create the run, enter the run key and a reason, press **Request break-glass**. Expect a row in state "requested".
3. As a **different** admin, press **Approve (2 of 2)** with a reason. Expect state "active" with an expiry 24 hours later.
4. On the run's panel, press **Release payment run**. Expect **Released**, and a `break glass used` alarm on the admin page.

### Check 16: dual-approved import (SPEC.md 7.3, backlog #1)
1. Only on a site where you no longer need demo mode: admin page, tab **Import payees**. Paste:
   ```
   vendor_id,legal_name,country,status,account_scheme,account,bank_code,account_verified_on,phone,phone_on_file_since,email,email_on_file_since,source
   V-2001,Kola Ltd,GB,active,IBAN,GB33BUKB20201555555555,,2025-03-01,+44 20 7946 0101,2025-03-01,,,Contract 2025-031
   ```
   Press **Propose import**. Expect a row "proposed, 1 payee, proposed by <you>" with `****5555` and "phone ****0101 since 1 Mar 2025", and "Waiting for a different admin to approve."
2. As a **different** admin, give a reason and press **Approve import**. Expect "applied". The Safi page's **Registry** tab shows Kola Ltd **Active** with "IBAN ****5555", and demo mode now reads "ended (real payees were imported)".
3. A wrong IBAN check digit in the CSV is refused with "line 2, account: IBAN check digits are wrong".

### Check 17: demo mode marks (backlog #4)
1. After **Load demo data**, the Registry tab and the case panel show a blue **Demo** tag next to each demo payee.
2. After a real import is approved (check 16), **Load demo data** is no longer offered and the loader refuses with "Demo mode has ended on this site".

### Check 18: judge mode, on a site with no real Safi data (SPEC.md 16)
1. Open **Apps > Safi** (the Safi page). Expect a "Judging Safi?" message with **Open the Safi admin page**. Press it (UNVERIFIED: whether the bridge router opens an admin page; if not, go to Jira settings > Apps > Safi).
2. On the admin page, the card **Judge demo**: pick a project, press **Set up judge demo**. Expect a green **Set up** lozenge and seven numbered links, `[Safi demo] ...`, each with what to do. The blue **Demo mode** banner reads "These cases and people are sample data. Safi's rules run exactly as they would for real. Demo mode switches off for good after your first real import."
3. In the project, the seven work items exist with the label `safi-demo`; items 6 and 7 also have `safi-payment-run` and a CSV attachment each (UNVERIFIED: the attachment upload from Forge; if items 6 and 7 have no attachment, tell Claude).
4. Follow the judge path in JUDGES.md, steps 2 to 7, as yourself. Expect every result in its "What you see" column. Demo people appear as "Tunde Bello (demo person)" with a **Demo person** badge in the activity and a **Demo data** tag in People.
5. Press **Set up judge demo** again (reload the admin page first): nothing new is created; the same checklist shows.

### Check 19: MCP tools (rovo:mcp, version 4.0.0)
1. Follow "Connecting Safi's MCP tools" in JUDGES.md, Rovo Studio part. Expect **Safi** under Connected apps with exactly two tools: **Is it safe to pay** and **Get Safi case status**.
2. Ask the published agent the is-safe-to-pay question in that section. Expect **DO_NOT_PAY, ACCOUNT_MISMATCH** and no account number in the answer.
3. Ask it "What is the status of <a demo work item key>?". Expect the state and the reason, and a "Read the case status" row in that case's Safi activity by "a Rovo agent using Safi's actions, for <you>", with the badge **Agent for person**. (Safi can't tell which Rovo agent called, so its records never name one.)
4. Optional, external client: the Claude Code part of the same section.

### Check 20: recovery clock (SPEC.md 2.4)
1. Admin page, tab **Recovery (0)**: the empty state "No recoveries".
2. Fill `MC-42`, `Acme Supplies Ltd`, `48250.00`, `GBP`, `2026-11-13`, `5555`, and "Supplier says they never received it". Press **Start 72-hour recovery clock**.
3. Expect a card "72 hours left" (or 71), "MC-42: GBP 48250.00, sent 2026-11-13, to ****5555", three steps "To do", each with a drafted text: the recall request asks for "a Hold Harmless Letter or Letter of Indemnity"; the IC3 checklist starts "File at https://www.ic3.gov". The tab now reads **Recovery (1)** and the **Alarms** tab has "A payment was reported as sent to a wrong account".
4. Typing a full account number in "Last 4 digits only" is refused: "Give only the last four digits of the wrong account".
5. For each step, type a note and press **Mark done**. After the third, the card shows **Closed**.

### Check 21: health check (SPEC.md 10, version 4.1.0)
1. Admin page, tab **Health**. Expect a headline lozenge and the sentence "Safi fails closed: when something here isn't OK, Safi refuses the actions it affects rather than guess."
2. Expect rows for Hash key, Database schema, Hourly ledger check, Release freeze, Open alarms, five Scope rows, Workflow validator on Approved and Released, Rovo and Safi Analyst, Demo mode. `read:jira-work` and `read:servicedesk-request` show **OK**; the other three scopes show **Check by hand**.
3. Before any payment run has moved and before Safi Analyst has answered, the validator and Rovo rows show **Check by hand** with the instructions. After Check 12 and Check 6, press **Check again**: both show **OK** with "last ran" and "last answered" times.
4. Engage the release freeze (Check 13). Press **Check again**: Release freeze shows **Refusing** with "Nothing can be approved, released or paid; is_safe_to_pay answers DO_NOT_PAY." Lift it with two admins afterwards.
5. Switch Jira to dark theme: lozenges and text stay readable.

### Check 22: who may start a recovery clock (version 4.2.0)
1. As a Jira admin, open the Safi page (Apps, Safi), tab **Recovery**. Expect the start form and the recoveries from Check 20.
2. As a non-admin Jira user, open the same tab. Until admin settings set the approver and AP groups, expect "Only Jira admins and members of the approver or accounts payable groups set in Safi can start or work a recovery clock. Nothing was changed." and no list.
3. As a portal customer, the Safi page isn't available; nothing to check.
4. Live check of the group lookup: once groups can be set, add a test user to the AP group, reload, and expect the form. Record what `/rest/api/3/user/groups` returns for a deleted account (UNVERIFIED until then).

### Check 23: group settings and roles (version 4.5.0, review R3)
1. Admin page, tab **Settings**. On the demo site (judge demo already set up), press **Set up judge demo** again on the first tab first: the approver, AP and payroll rows then show one of your groups and a **Demo groups** note.
2. Follow the judge path (JUDGES.md) as yourself: assigning yourself as verifier, the callback, approving and payment-run approve and release all still work.
3. Propose a change (for example AP groups to a group you are not in) with a reason. Expect "Waiting for a second admin" and no **Approve** button for you. As a second Jira admin, approve: expect "Approved, waiting for the delay" and the time it takes effect (24 hours). Cancel it before then and expect **Cancelled**.
4. Propose an empty approver list: expect "Approver groups can't be empty". Propose a group name that doesn't exist: expect "There is no Jira group named".
5. Health tab: **Approver and AP groups** shows **Attention** (seeded for the demo) and **Pending settings changes** while one is pending.
6. Live check (UNVERIFIED until done): record what `/rest/api/3/groups/picker` returns for an existing and a missing name, and that a user outside the groups gets "isn't in ... set in Safi" on Approve.

