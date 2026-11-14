# Safi: Payment Verification

The Forge app, week 1. `spike/` stays as it was. Spec: [../SPEC.md](../SPEC.md). Threat model: [../THREAT-MODEL.md](../THREAT-MODEL.md).

## What is built

| Area | Where | Notes |
|---|---|---|
| Forge SQL schema and migrations | `src/db/schema.js`, `src/platform/db.js` | SPEC.md section 7 tables, one statement per migration, no foreign keys, BIGINT epoch ms timestamps. Migrations run on first use and hourly |
| Vendor and payee registry | `src/registry/` | Masked values plus salted SHA-256 hashes. Onboarding may seed a payee's first verified account and contacts; later changes need a case. Every write bumps `registry_version` and is ledgered |
| Actor engine | `src/actor/` | `resolveActor` (UI, Rovo action, MCP, Jira event, JSM reporter, system) and rules R1 to R3. Lookup failures fail closed to UNKNOWN |
| Attribution ledger | `src/ledger/` | Insert-only from `append.js`, per-case SHA-256 chain, retry when two writers race for a `seq`, `verifyChain` reports the first broken row |
| Hold state machine | `src/cases/` | HELD, AWAITING_APPROVAL, RELEASED, REJECTED, NEEDS_TRIAGE. Hold placed on case open, lifted only when no other case on the payee is open |
| Gate table | `src/gates/policy.js` and `src/gates/*` | SPEC.md section 3 as data; pure gates for contacts, payment-run approve and release (B1 to B7), condition, tamper, `is_safe_to_pay`, recovery clock |
| In-code hold | `src/handlers/issueUpdated.js` | A "Payment run" that reaches Approved or Released without the matching Safi ledger row is moved back and the move is logged with who did it |
| Intake | `src/handlers/issueCreated.js`, `src/intake/` | Created work item classified by JSM request type, issue type or summary; `Key: value` lines read from the description |
| Issue panel skeleton | `src/frontend/index.jsx` | Case state, payee, callback contacts (cooling-off shown), ledger timeline, Verify chain, Load demo data. No callback or approval forms yet |

Not in week 1, by the build plan: CSV parser and checksums (Nov 22), validator and condition modules (Nov 23 and 24), tamper wiring for Jira mirrors (Nov 25), callback screen (Nov 26), Rovo modules (Dec 3 onward), R4 group conflicts.

## Tests

```bash
npm install
npm test
```

`node --test` with Node's built-in SQLite as a stand-in for Forge SQL, running the real migrations. The only dialect change is `AUTO_INCREMENT` (see `test/helpers/db.js`). 151 tests, including one block per gate-table row (`test/gate-table.test.js`, which also checks the table still matches SPEC.md), `manifest-authority`, `resolver-authority` (UI-only contexts) and `ledger-insert-only`, the contact-reveal rules, the global ledger anchor tamper tests, fraud review, form-first intake and the admin self-test (run against SQLite).

## Deployed (2026-11-14)

- Registered as `safi` in the Safi Developer Space. App id in `manifest.yml`.
- Encrypted Forge variable `SAFI_HASH_SALT` set on `development` (random, never printed or stored anywhere else). Hashes on this site depend on it: if it is lost, hashed values cannot be matched again and the demo data must be reloaded. Set a new one per environment with `forge variables set --encrypt -e <env> SAFI_HASH_SALT <value>`.
- `forge lint`: no issues. Deployed to `development`, now version 3.0.0 (the new `read:servicedesk-request` scope made it a major version), upgraded in Jira on one-atlas-huex.atlassian.net. `forge eligibility`: eligible for Runs on Atlassian.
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
