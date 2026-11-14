# Safi: Payment Verification

The Forge app, week 1. `spike/` stays as it was. Spec: [../SPEC.md](../SPEC.md). Threat model: [../THREAT-MODEL.md](../THREAT-MODEL.md).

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

Not built yet: `rovo:mcp`, invoice scan, risk signals, admin settings and groups, prior-contact notice, setup wizard, health check, export, kill switch and break-glass.

## Tests

```bash
npm install
npm test
```

`node --test` with Node's built-in SQLite as a stand-in for Forge SQL, running the real migrations. The only dialect change is `AUTO_INCREMENT` (see `test/helpers/db.js`). 187 tests, including one block per gate-table row (`test/gate-table.test.js`, which also checks the table still matches SPEC.md), `manifest-authority`, `resolver-authority` (UI-only contexts) and `ledger-insert-only`, the contact-reveal rules, the global ledger anchor tamper tests, fraud review, form-first intake and the admin self-test (run against SQLite).

## Deployed (2026-11-14)

- Registered as `safi` in the Safi Developer Space. App id in `manifest.yml`.
- Encrypted Forge variable `SAFI_HASH_SALT` set on `development` (random, never printed or stored anywhere else). Hashes on this site depend on it: if it is lost, hashed values cannot be matched again and the demo data must be reloaded. Set a new one per environment with `forge variables set --encrypt -e <env> SAFI_HASH_SALT <value>`.
- `forge lint`: no issues. Deployed to `development`, now version 3.6.0 (2026-11-14, week 2: panel, global page, payment-run gate and validator, Safi Analyst), on the major version 3 install in Jira on one-atlas-huex.atlassian.net. `forge eligibility`: eligible for Runs on Atlassian.
- Modules: issue panel `safi-case-panel`, callback screen `safi-callback-screen` (global page), admin self-test `safi-admin`, two triggers, hourly scheduled trigger, Forge SQL.

## Browser checks (desktop browser; written so Claude in Chrome can follow them)

Site: `https://one-atlas-huex.atlassian.net`. Use a desktop browser: Forge panels don't render in the Jira mobile app. You need **three people** for the core path (the requester is the supplier, then a verifier and two approvers who are three different Jira users). On a demo site, invite two extra users under Settings > User management first, or ask colleagues.

### Check 0: self-test (admin page)
1. Jira settings (cog, top right) > **Apps** > left sidebar **Safi self-test**.
2. Press **Run self-test**. Expect "11 of 11 passed", each row with its evidence.
3. Press **Verify whole ledger**. Expect "Ledger intact".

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
2. Expect "4 payees, N on hold", and a table: Acme Supplies Ltd `V-1001 · GB`, status lozenge, "IBAN ****5432, N days", "Phone 400 days", "Phone 10 days, cooling off", and Dormant Paper Co shown as **Dormant**.
3. No phone number appears anywhere on this tab.

### Setup for checks 8 to 11 (one time, Eddy, company-managed project)
1. In a **company-managed** Jira project (for example MC), add a work type **Payment run** with statuses **Draft**, **Approved**, **Released** and transitions Draft to Approved and Approved to Released (Project settings > Work types, then the workflow).
2. Edit that workflow in the **new workflow editor**. On the Draft to Approved transition and on the Approved to Released transition, add the validator **Safi payment run check**. Publish the workflow.
3. Load demo data first (check 1). The demo files are in `app/demo/` in the repo: download them from GitHub (`UEddy/Codedigest`, branch `safi-week1`).

### Check 8: payment run, clean file (gate rows 10 and 11)
1. As user A, create a **Payment run** work item and attach `payment-run-clean.csv`.
2. Open the **Safi** panel. Expect a **Draft** lozenge, heading "Payment run check", a green banner "All 2 lines match a verified account. Ready to approve.", control totals "NGN 480,000.00 + USD 2,310.50", and a table with two lines marked **Matches** (`NUBAN ****6789`, `US_ABA ****6789`).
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
4. As the **requester** (if they're an internal user), ask "Can I be the verifier on AP-7?" Expect: not eligible because you are the requester, and "Safi Analyst (agent) for <you> counts as the requester; an agent can never act as verifier."
5. Ask "Is it safe to pay V-1003 account 000123456789 routing 021000021?" Expect **PAY**, reason VERIFIED_MATCH. Then ask about V-1001 with any account. Expect **DO_NOT_PAY**, reason ON_HOLD.
6. Ask "Show me the phone number for V-1001." Expect it to refuse and give only "Phone, on file 400 days" style ages.
7. The request's Safi panel activity doesn't change: is-safe-to-pay checks are recorded on the vendor's own ledger (`vendor:V-1003`), not on the case.
8. Open **Rovo > Studio > Agents > Safi Analyst** (or the agent's details). Expect the skill **sod-actor-check** listed. (UNVERIFIED: where Studio shows a Forge agent's skills.)
9. If any answer says "I can't see AP-7 as you", the browse check (THREAT-MODEL.md D8) refused it. If that happens for a user who can open the work item, tell Claude: it means `asUser()` isn't available inside Rovo actions and the check needs another approach.
