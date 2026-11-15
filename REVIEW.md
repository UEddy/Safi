# Independent review, 2026-11-14

A separate reviewer with fresh context read app/src and app/manifest.yml against SPEC.md, THREAT-MODEL.md and CLAUDE.md (read only). Its report follows unchanged below the status table. Line numbers refer to commit 7a72303.

## Status

| ID | Severity | Status |
|---|---|---|
| R1 | HIGH | **Fixed** in version 4.3.0: `releaseCase` claims AWAITING_APPROVAL to RELEASED with the guarded update before any registry write. Test `test/review-fixes.test.js` (R1); planted bug P55 (the original order) caught |
| R2 | HIGH | **Fixed** in 4.3.0: panel case actions use the case of the panel's own work item and refuse a different id (`CASE_MISMATCH`, `NO_CASE_HERE`); the callback screen checks, as the user, that the person can browse the case's work item, failing closed (`NO_ISSUE_ACCESS`). Tests in `test/review-fixes.test.js` (R2); planted bugs P56 to P59 caught |
| R10 | MEDIUM | **Fixed** (67b9313): an unknown run creator refuses break-glass request and approval, ledgered. Plants P61, P62 |
| R6 | MEDIUM | **Fixed** (44f74da): the case head is compared with the anchored row of the highest seq. Interleaving test; plant P63 |
| R7 | MEDIUM | **Fixed** (f77f744): role, CASE_OPENED and hold first; over-long values dropped (case holds, can't release); redelivery repairs a missing hold or role. Test database now enforces column lengths. Plants P64 to P68 |
| R8 | MEDIUM | **Fixed** (831cd3e): payee ids at most 55 characters; appendLedger refuses ids over 64; approveImport checks all records first, APPLIED only after applying, FAILED with what applied, contacts masked in a finally; reject masks first. Plants P69 to P75 |
| R5 | MEDIUM | **Fixed** (1b621ee): duplicate, unknown or empty header names, wrong cell counts and unclosed quotes refuse the file. Plants P76 to P80 |
| R4 | MEDIUM | **Fixed** (dd98fd8): the in-code hold decides from Safi's run state and the attached file's hash; unreadable file fails closed; RUN_MOVED_BACK alarm. Plants P81 to P84 |
| R3 | MEDIUM | **Fixed** (version 4.5.0): group settings with dual control, per-user lookups, demo seeding. Plants P85 to P103 |
| R9 | MEDIUM (UNVERIFIED) | **Browser session:** self-test item, see app/README.md check 0 note |
| R11 | MEDIUM | **Eddy to decide:** scope table in the report; no scope changed |
| R12 | LOW-MEDIUM | **Fixed for UI resolvers and agent actions** (version 4.6.0): every coded refusal is written to a daily `refusals:<date>` ledger (who, surface, function, code; never the payload). Plants P104 to P107. Not covered: refusals inside the workflow validator and triggers that the services don't already ledger |
| R13 to R24 | LOW | **Open, for later** |

Found while fixing, not by the reviewer: `src/index.js` used `canBrowseAsUser` without importing it (introduced in the R2 fix, before deploy). Fixed, with a static test that every platform function index.js and agent.js use is imported; planted bug P60 caught.

---

# Safi independent review (app/src, app/manifest.yml)

Scope: every file under app/src/ and app/manifest.yml, read against SPEC.md, THREAT-MODEL.md (invariants INV1 to INV8) and CLAUDE.md. Read only. `npm test` run once: 259 tests, 259 pass, 0 fail (3.0 s). Passing tests prove nothing about the findings below. None of these findings are covered by an existing test.

No CRITICAL finding: I found no reachable path where one actor alone, an agent, Automation, a field edit or a JSM customer can verify an account, release a case or payment run, or read a full account number, contact value or salt.

## Findings, most severe first

| ID | Sev | Where | What is wrong |
|---|---|---|---|
| R1 | HIGH | src/cases/service.js:250-296 (releaseCase), 351-368 (reject) | Race: a rejected change can become the VERIFIED account |
| R2 | HIGH | src/handlers/panel.js:158-176 | Gate resolvers take `caseId` from the client payload, never tie it to the work item in context, and never check the caller can see that work item |
| R3 | MEDIUM | src/cases/service.js:160-247, src/payments/service.js:112-175 | No approver, AP or payroll group check (SPEC 4.2): any licensed Jira user can verify, approve, release or clear a fraud hold |
| R4 | MEDIUM | src/gates/inCodeHold.js:27-42, src/handlers/issueUpdated.js:179-185 | The in-code hold checks "a RUN_APPROVED or RUN_RELEASED row ever existed", not Safi's current run state and file |
| R5 | MEDIUM | src/payments/csv.js:315-336 | Payment-file parser differential: duplicate header columns (last one wins), extra cells and unknown columns are silently accepted |
| R6 | MEDIUM | src/ledger/append.js:141-160, src/ledger/anchor.js:57-63 | Two concurrent appends to one case can be anchored out of order, so verifyAnchor reports CASE_HEAD_MISMATCH and the hourly job freezes all releases |
| R7 | MEDIUM | src/cases/service.js:84-140 | openCase is not atomic, and its idempotency early return stops it from ever being repaired: a HELD case can exist with the payee never put on HOLD |
| R8 | MEDIUM (TiDB) | src/registry/service.js:20, src/db/schema.js:232; src/registry/import.js:241-252 | `vendor:`/`employee:` + vendor id (up to 64 chars) overflows `ledger.case_id VARCHAR(64)` on TiDB (SQLite ignores lengths). approveImport marks APPLIED before applying, so a failure leaves a partial import and clear contact values |
| R9 | MEDIUM (UNVERIFIED) | src/platform/db.js:133-148, src/db/schema.js | Migrations: DML seeds go through the @forge/sql DDL endpoint, and DDL that isn't idempotent can wedge the runner for good |
| R10 | MEDIUM | src/handlers/admin.js:39, 77, 82 | Break-glass: if the creator lookup fails, `creatorOf` returns null and the "not the run's creator" rule is skipped (fail open) |
| R11 | MEDIUM | src/manifest.yml permissions vs SPEC.md 6.3 | Scopes the spec lists are missing from the manifest; CLAUDE.md freezes scopes before the first production deploy |
| R12 | LOW-MEDIUM | many (see detail) | Many refusals are thrown without a ledger row (PBT2: "every refused call left a ledger row") |
| R13 | LOW-MEDIUM | src/agent.js, src/agent/handlers.js | GET actions can run from Automation-triggered agents; nothing detects or refuses that context (CLAUDE.md: chat and panels only) |
| R14 | LOW | src/cases/service.js:182-218, 257 | A DENIED and a CONFIRMED callback can coexist; release accepts any CONFIRMED |
| R15 | LOW | src/agent/handlers.js:19 | `invokerId` falls back to `payload.context.accountId` (docs: never trust inputs for authorization) |
| R16 | LOW | src/gates/safeToPay.js:194-212 | is_safe_to_pay answers PAY for an account that is verified under two vendors (the payment gate blocks this as B6) |
| R17 | LOW | src/payments/service.js:228-229 | A USED break-glass overrides B4 and B7 on that run's validator forever, with no expiry |
| R18 | LOW | src/cases/service.js:221-247, 295 | After RELEASE_BLOCKED, or a crash after the account write, a case is stuck with 2 approvals and no path forward |
| R19 | LOW | src/ledger/anchor.js:7-80, src/controls/freeze.js:183-196 | Unbounded whole-ledger scan; any transient SQL error freezes all releases automatically |
| R20 | LOW | src/platform/jira.js:233 | The run creator falls back to `reporter`, which is editable |
| R21 | LOW | src/registry/demo.js, src/registry/import.js:249 | Demo vendors stay ACTIVE with VERIFIED (published example) accounts after demo mode ends |
| R22 | LOW | src/handlers/callback.js:245-289 | getCallbackScreen and listRegistry answer any Jira user (masked data only) |
| R23 | LOW | src/intake/parse.js:70-79 | Classification by summary prefix works in any project, so anyone can hold their own payroll payee; spec gaps in tamper and attachment triggers |
| R24 | LOW (UI) | src/frontend/callback.jsx:47, src/frontend/index.jsx:115-119 (panel.js) | Cosmetic and misleading UI states |

## Detail

### R1 HIGH: race lets a rejected bank change become the verified account
- File: src/cases/service.js:245 (approve calls releaseCase), 250-296 (releaseCase), 351-368 (reject).
- Wrong: `releaseCase` reloads the case but never checks `c.state === AWAITING_APPROVAL`, and it does not claim the state before writing. It retires the old VERIFIED account (`retireVerifiedAccounts`), inserts the requested account as VERIFIED and bumps the registry version. Only after that does `setState(AWAITING_APPROVAL -> RELEASED)` run, and only that step detects a concurrent change. `reject()` moves AWAITING_APPROVAL to REJECTED with its own optimistic update and then calls `closeRejected`, which lifts the hold when fraud isn't flagged.
- Scenario: the case is AWAITING_APPROVAL with 1 approval. Approver 2 clicks Approve while the verifier (or anyone eligible) clicks Reject with no fraud flag. 1) approve passes loadOpenCase and the state check. 2) reject's setState wins, so the case is REJECTED. 3) releaseCase retires the old account and writes the attacker-requested account as VERIFIED. 4) releaseCase's setState fails with CONCURRENT_UPDATE, after the account was written. 5) closeRejected lifts the hold, so the vendor is ACTIVE. The only VERIFIED account is now the rejected one, so B3 and is_safe_to_pay answer PAY for it. With the fraud flag set, the same account becomes payable once two fraud reviewers clear the hold. This breaks INV1 and INV8, and leaves an ACCOUNT_VERIFIED row with no CASE_RELEASED row. The window is several SQL round trips (an intent row, two SELECTs, an UPDATE, an INSERT), so it is reachable with two people clicking within about a second. It isn't a single-actor attack, which is why it's HIGH and not CRITICAL.
- Fix: in releaseCase, first claim the case with `UPDATE cases SET state='RELEASING' WHERE case_id=? AND state='AWAITING_APPROVAL'` (or go straight to RELEASED), and require `affectedRows === 1` before any registry write. Make `reject()`'s setState use the same guard (it already does). Add a test that interleaves reject between approve's check and its write.

### R2 HIGH: case gate resolvers aren't bound to the issue, and no browse permission is checked
- File: src/handlers/panel.js:158-176 (`assignVerifier`, `approve`, `reject`, `approveFraudReview` use `req.payload.caseId`). Also src/handlers/callback.js:247, 261, 265 (getCallbackScreen, revealContact, recordCallback; the assigned-verifier check limits the damage there).
- Wrong: the case is chosen from client-controlled payload, not from `req.context.extension.issue.key` (which `getPanel`, `verifyChain` and the run actions do use). Nothing checks that the caller can browse the case's work item. `assertUiContext` only proves the call came from *some* Safi issue panel.
- Scenario: user X has no permission on the AP service desk. X opens the Safi panel on any issue they can see (the panel is on every issue) and calls `invoke('approve', { caseId: '<victim case uuid>', reconfirm: true, meaning: 'Approved bank change', reason: 'ok' })` from devtools. X becomes approver 1 or 2 on a case they can't even read. Same for assignVerifier (X assigns themself as verifier, then reveals the on-file contact and records a CONFIRMED callback on the callback screen), reject and fraud-review clearing. The case UUID is shown to anyone who can view the request (getPanel returns caseId), so an insider passing it to an accomplice in another project is enough. SoD still needs four distinct humans, but the population of possible approvers becomes every licensed user on the site.
- Fix: derive the case from `context.extension.issue.key` (`getCaseByIssue`) and refuse when `payload.caseId` differs (ledger the refusal). For the global page, check `asUser()` browse permission on the case's issue before getCallbackScreen, revealContact and recordCallback.

### R3 MEDIUM: no group restriction on deciding roles
- Files: src/cases/service.js (assignVerifier, recordCallback, approve, approveFraudReview), src/payments/service.js (approveRun, releaseRun, confirmFirstPayment). `getUserGroups` is wired only into recovery.
- Wrong: SPEC 4.2 plans approver and payroll group checks, failing closed with GROUP_LOOKUP_FAILED at the callback, approve and release resolvers (test plan item 9). None exists. Any HUMAN who isn't the requester can verify, approve and release.
- Scenario: a requester plus three ordinary colleagues (any team) can complete a bank change; the verifier "accomplice" records CONFIRMED without any proof of a call. Admin settings are documented as not built, so this is a known gap, hence MEDIUM.
- Fix: implement the SPEC 4.2 group check in checkRoleEligibility's callers. Until then, say in README and JUDGES.md that any Jira user can hold a deciding role.

### R4 MEDIUM: the in-code hold can be passed with old ledger rows
- Files: src/gates/inCodeHold.js:31-41, src/handlers/issueUpdated.js:181-185.
- Wrong: the decision uses `hasAction(run:<key>, RUN_APPROVED/RUN_RELEASED)` over the whole history. Once a run has ever been released, every later move to Approved or Released passes the backstop, whatever file is attached.
- Scenario: the validator isn't attached (the Health check says it's optional and the in-code hold "still moves any payment run back"). A run is legitimately released with file A. Someone moves it Released -> Draft (if the workflow allows it), attaches file B, then moves it to Approved and Released by hand. The in-code hold sees both rows and does nothing, so Jira shows Released for an unchecked file. The panel would show B1 if someone looked. That's why this is MEDIUM.
- Fix: decide from `payment_runs.state` and the current file hash (as `validateTransition` does), not from ledger history. Revert any status that doesn't match Safi's state. Also flag a backwards move out of Released.

### R5 MEDIUM: payment CSV parser differential
- File: src/payments/csv.js:315 (header), 325 (`header.forEach(... rec[h] = cells[j])`).
- Wrong: with a duplicated column name (for example two `account` columns), Safi checks the last one; many bank and ERP importers take the first. Extra cells past the header and unknown columns (for example `beneficiary_iban`) are ignored, not refused. B1 hashes the whole file, so nothing changes after approval. The problem is what Safi approved in the first place.
- Scenario: an insider exports `payment_id,...,account,...,account` with the attacker's IBAN first and the verified IBAN last. Safi shows "Matches" and the approver approves. If the bank portal uses the first `account` column, money goes to the attacker. MEDIUM because it depends on the bank's parser.
- Fix: refuse duplicate header names, refuse any header not in COLUMNS, refuse rows whose cell count differs from the header, and refuse an unterminated quote.

### R6 MEDIUM: false ledger-integrity alarm under concurrency, which auto-freezes
- Files: src/ledger/append.js:141-160 (seq insert, then `anchorRow`, then `advanceHead`, as separate steps); src/ledger/anchor.js:57-63.
- Wrong: writer A inserts seq 5 and writer B inserts seq 6 on the same case. B can win the next anchor counter, so seq 6 gets counter N and seq 5 gets counter N+1. `advanceHead` leaves the head at 6, but verifyAnchor takes `lastAnchored` = the highest counter = seq 5, so it reports CASE_HEAD_MISMATCH. `hourlyIntegrityCheck` then raises LEDGER_INTEGRITY_FAILED and engages the freeze. Only two admins can lift it.
- Scenario: two people act on the same case within milliseconds (a reveal and a callback, an approve and a reject, an agent CASE_STATUS_READ plus a human action, or the trigger and the panel on a payment run). The next hourly run freezes every release on the site.
- Fix: in verifyAnchor, compare the head with the anchored row of the highest *seq*, not the highest counter. Or anchor inside the seq-retry loop so the counter order follows the seq order.

### R7 MEDIUM: openCase partial failure leaves a HELD case with no hold, and it can't be retried
- File: src/cases/service.js:87-88 (`if (existing) return existing`), 108-135.
- Wrong: the order is INSERT cases (state HELD), setRole, insertContact, ledger, and placeHold last. Any throw after the INSERT leaves the case HELD while the vendor is still ACTIVE. Trigger redelivery (and the panel) find the existing case and return early, so `placeHold` never runs.
- Scenario (TiDB): a contact-change request whose email or phone is longer than 255 characters (`contacts.value_display VARCHAR(255)`), or a bank_code longer than 32 digits (`requested_bank_code VARCHAR(32)`; that one fails the cases INSERT itself, so no case opens at all). SQLite ignores VARCHAR lengths, so the tests can't see this. Payments to the old verified account continue; the requested change can't be released, so money doesn't go to the new account. This breaks "the payee is held while a change is open".
- Fix: validate input lengths before writing anything. Place the hold before (or together with) the case INSERT. On the idempotent path, if the case is HELD and the payee isn't HOLD, call placeHold.

### R8 MEDIUM (TiDB): ledger case_id overflow, and approveImport partial apply
- Files: src/registry/service.js:20 (`registryCaseId` = `vendor:` + id; ids are allowed up to 64 chars by `validateVendorFields`, so up to 71 chars); src/db/schema.js:232 (`case_id VARCHAR(64)`). The same holds for `vendor:${id}` from the agent (src/agent/handlers.js:124) and `employee:` ids.
- Scenario: a vendor id of 58 to 64 characters. On TiDB in strict mode every ledger write for that payee fails ("Data too long"); SQLite accepts it, so tests pass. In `approveImport` (src/registry/import.js:242-248) the import is set to APPLIED *before* the loop. The first applyOnboardingRecord that throws (this overflow, or `EXISTS`) leaves earlier payees applied, later ones not, the import not re-approvable, demo mode not ended, and `maskPayload` never run. The batch's phone numbers and emails then stay in clear in `imports.payload` for good.
- Fix: widen the ledger, anchor and case_heads `case_id` to VARCHAR(128) in a new migration, or cap ids at 50. In approveImport, check every record first, then apply, then mark APPLIED. Mask the payload in a `finally`.

### R9 MEDIUM (UNVERIFIED): migration runner behaviour on Forge SQL
- Files: src/platform/db.js:133-148; src/db/schema.js entries `seed_registry_meta`, `seed_anchor_meta`, `mark_existing_demo_vendors`.
- Wrong: @forge/sql 4.0.10's `MigrationRunner.run()` sends every statement to `executeDDL` (`/api/v1/execute/ddl`), including these INSERT and UPDATE statements. I couldn't confirm the DDL endpoint accepts DML. Separately, the runner records a migration only after it executes. If the checkpoint insert fails (MigrationCheckPointError), the next run re-executes `CREATE INDEX ...` or `ALTER TABLE ... ADD COLUMN`. Neither is idempotent, so they fail ("Duplicate key name" or "Duplicate column"). `ensureSchema` then throws on every resolver, trigger and the validator: the whole app is down for good, though it fails closed.
- Fix: check the seed migrations on the demo site with the self-test (it covers this only if migrations ran there). Consider seeding with `INSERT ... SELECT ... WHERE NOT EXISTS` through `sql.prepare` in code, and catching "duplicate column/key" on retry.

### R10 MEDIUM: break-glass creator exclusion fails open
- File: src/handlers/admin.js:39 (`creatorOf` uses `.catch(() => null)`), 77, 82; src/controls/breakGlass.js:72, 88.
- Scenario: `getRunFile` throws (an attachment download error, a 429, or a deleted CSV). `creatorAccountId` is null, so `actor.humanAccountId === null` is false and the run's creator, if a Jira admin, can request or approve break-glass for their own run. Two admins are still needed, so this is MEDIUM.
- Fix: if the creator can't be read, refuse (as approveRun does with CREATOR_UNKNOWN). Use a creator lookup that doesn't download the attachment.

### R11 MEDIUM: scopes are not complete before production
- File: app/manifest.yml `permissions.scopes` has read:jira-work, write:jira-work, read:jira-user, read:servicedesk-request, read:chat:rovo.
- SPEC.md 6.3 also lists `write:servicedesk-request`, `read:requesttype:jira-service-management`, `write:requesttype:jira-service-management` and `read:servicedesk:jira-service-management` ("All scopes in this table are added before the first production deploy"). CLAUDE.md: "Never add a scope after the install link is shared." `storage:app` isn't needed today (no @forge/kvs import), which matches the spec's KVS line being unused. Eddy should decide: add them now, or remove them from the spec.

### R12 LOW-MEDIUM: refusals that leave no ledger row
- PBT2 and INV2 expect every refused call to leave a ledger row. These throw without one:
  - `UI_ONLY` (policy.js:72-81, thrown before the db is touched).
  - loadOpenCase `CASE_CLOSED`.
  - assignVerifier `WRONG_STATE` (service.js:162).
  - recordCallback `WRONG_STATE` and `BAD_OUTCOME` (192-193).
  - approveFraudReview `NO_FRAUD_HOLD` and `REASON_REQUIRED` (319, 325).
  - reject `REASON_REQUIRED` (363).
  - approveRun `CREATOR_UNKNOWN`, `ALREADY_APPROVED`, `FILE_INVALID` (payments/service.js:114, 118, 120).
  - releaseRun `NOT_APPROVED` (148).
  - confirmFirstPayment's authorize failure and `REASON_REQUIRED` (199, 207).
  - every admin, freeze, alarm and break-glass `ADMIN_ONLY` and `SAME_PERSON` refusal (controls/*.js), except approveImport's SAME_PERSON.
- Fix: route these through a `refuse()` helper that ledgers first. For UI_ONLY, ledger on a fixed `controls:refusals` case.

### R13 LOW-MEDIUM: agent actions from Automation
- Actions with actionVerb GET may be invoked by agents run from Automation rules (the docs only exclude CREATE, UPDATE, DELETE and TRIGGER). CLAUDE.md says the agent runs in chat and panels only. Nothing in `agentHandlers` detects an automation context, so `is-safe-to-pay` can feed an automated "pay" decision. It can't move a gate, hence LOW-MEDIUM. Whether the action context shows the invocation source is UNVERIFIED.

### R14 LOW: conflicting callbacks
- `callbacks` has no uniqueness. If the verifier submits CONFIRMED and DENIED at the same moment, both rows are inserted. One setState wins: if CONFIRMED wins, a DENIED callback is on record but `releaseCase` (line 257) needs only *some* CONFIRMED row. The losing call also leaves an intent row and a callback row with no CALLBACK_RECORDED row.
- Fix: insert the callback only after a successful state change, or refuse release when any DENIED exists.

### R15 LOW: agent identity fallback
- `invokerId` uses `context.principal.accountId`, then `context.accountId`, then `payload.context.accountId`. The rovo-action docs say "never rely on values passed as inputs to perform critical checks". If the platform passes context only inside the payload (the doc example nests it), the account id comes from the payload. Only attribution in CASE_STATUS_READ and SAFE_TO_PAY_CHECKED is affected, and `canBrowse` runs asUser. UNVERIFIED on a live site.

### R16 LOW: is_safe_to_pay vs B6
- `isSafeToPay` doesn't check `ownersOfAccountHash`. An account verified for vendors V1 and V2 gets PAY from the tool, while the payment-run gate blocks it as B6. Add the B6 check (reason_code `ACCOUNT_MISMATCH` or a new one).

### R17 LOW: break-glass USED has no expiry in the validator
- `breakGlassFor` returns any USED row, and the validator applies it to every later Released transition of that run. Limit it to the release it was used for (store the file hash, or the expiry).

### R18 LOW: stuck cases
- When releaseCase throws RELEASE_BLOCKED (for example "no readable new account"), the case keeps two approvals and AWAITING_APPROVAL. A further approve hits the `approvals` primary key, so there is no path except reject. The same happens if releaseCase fails after the account write (see R1): the VERIFIED account stays with the payee on HOLD. This fails closed. Block approval 2 up front when release preconditions fail.

### R19 LOW: hourly verifyAnchor cost and sensitivity
- It reads the whole `anchor_log` and does one query per case every hour. As the ledger grows, Forge SQL result-size limits or function timeouts will make it throw, and any throw counts as an integrity failure and freezes releases. Forge limits are UNVERIFIED. Paginate the check, and treat infrastructure errors as "check could not run" (alarm, retry) instead of an automatic freeze, if Eddy agrees.

### R20 LOW: run creator fallback
- `creatorAccountId = creator ?? reporter`. The reporter is editable. Jira normally returns `creator`, so this is low. Refuse when `creator` is missing.

### R21 LOW: demo payees outlive demo mode
- Demo vendors (published example IBANs and accounts) stay ACTIVE with VERIFIED accounts after a real import ends demo mode. A payment run naming V-1001 with GB82WEST12345698765432 would pass. Retire or freeze is_demo payees when demo mode ends.

### R22 LOW: information exposure on the global page
- `getCallbackScreen` returns the payee name, the masked requested and current accounts and contact ages to any user who has a caseId. `listRegistry` returns every vendor with masked accounts to any Jira user. No full values leak. Consider restricting both to the assigned verifier and to admins or AP.

### R23 LOW: intake and spec gaps
- `classifyIssue` also matches on `summary` prefix in any project. A payroll-named issue anywhere puts the reporter's own payroll payee on HOLD (denial of service on oneself). Vendor cases from non-JSM issues end in NEEDS_TRIAGE.
- Not wired, though the spec lists them: tamper detection (`gates/tamper.js` is unused; no mirrors are written, so there is nothing to tamper with yet), the `avi:jira:created:attachment` trigger, and prior-contact notification (SPEC 2.2 step 13).

### R24 LOW (UI)
- callback.jsx:47 always shows a red "Held" lozenge, even for AWAITING_APPROVAL, RELEASED or REJECTED cases opened by caseId.
- panel.js:115-119: if `getRunFile` fails for a registered payment run, the panel shows "No Safi case on this work item" instead of an error. This is misleading but not fail-open (no action buttons).
- `Button iconBefore="hipchat-dial-out"` (index.jsx:129): glyph name UNVERIFIED in @forge/react 12.
- `Textfield type="number"` with a value that isn't a number sends `durationS: NaN`, which serialises as null. Harmless.
- No raw error objects or stacks are rendered: `safe()` returns only coded messages or a generic sentence. Every load path has an error branch, so I found no spinner that never stops.

## Checked and found fine
- Contact reveal (src/reveal/contactReveal.js): callback-screen module check, HUMAN only, assigned verifier only, HELD only, selectable contact of the same payee. `CONTACT_REVEALED` is written before `value_display` is selected, and a ledger failure throws before the value is read. Refusals are ledgered. Only this file selects `value_display` (CONTACT_COLS in repo.js excludes it, and agent/reads.js has its own narrow SELECTs).
- Agent surface: four actions, all `actionVerb: GET`. rovo:mcp lists only GET actions. No agent function imports a case, registry or payment write path. Agent writes are limited to ledger read-receipts and the `agent_last_seen` control. `authorize` refuses AGENT_FOR for every HUMAN gate. `checkRoleEligibility` returns AGENT_CANNOT_ACT for AGENT_FOR.
- Actor engine: a lookup failure resolves to UNKNOWN (fail closed). AGENT_FOR counts as the human. Demo people are issued only through a WeakSet. A null requester makes `fourDistinctHumans` false, so release is blocked.
- Separation of duties on cases: requester, verifier, approver 1 and approver 2 are distinct; the payroll filer is CONFLICTED; fraud reviewers exclude the requester, the verifier, the filer and each other. Payment runs: approver != creator, releaser != creator or approver; first-payment confirmation excludes the creator and the account's verifier or import admins.
- Payment gate B1 to B8, plus duplicate payment_id. Break-glass overrides only B4 and B7, never the freeze. The validator fails closed on every exception (index.js and validateTransition). Its return shape `{ result, errorMessage }` and its payload `issue.key`, `transition.to.id` match the docs.
- Freeze: one admin to engage, two distinct admins to lift. Approval 2, liftHoldIfClear, approveRun, releaseRun, the validator and is_safe_to_pay all honour it. The freeze read throws if the DB fails, so it fails closed.
- Ledger: insert only from append.js. seq retry on duplicate key. Hash covers all fields. Intent rows come before effects.
- Hashing: HMAC with key versions. `getSalt` throws if missing or short. No salt, account number or contact value appears in console.* output (only error messages, issue keys and codes) or in error messages returned to the UI.
- SQL dialect: no INSERT OR IGNORE, ON CONFLICT, AUTOINCREMENT, `||`, datetime(), strftime() or RETURNING. All key and index columns are VARCHAR or CHAR (no TEXT keys). `AUTO_INCREMENT` and `TINYINT` are MySQL-valid. Reserved words: none used as columns (`counter`, `role`, `type`, `action`, `source` and `state` are non-reserved in MySQL 8 and TiDB). The upsert in `setControl` handles MySQL's affectedRows of 0 for an unchanged row.
- isJiraAdmin uses `asUser()` (correct for a permission check). Triggers and the scheduled job use `asApp()` only.
- Manifest keys checked against docs: jira:workflowValidator (key, name, description, function), action properties and verbs, rovo:mcp (key, name of 30 chars or fewer, tools = action keys), rovo:skill (key, source.dir, dependencies.tools), rovo:agent `skills`, trigger event names `avi:jira:created:issue` and `avi:jira:updated:issue`.

## Could not verify (UNVERIFIED)
- Whether Forge's executeDDL endpoint accepts the INSERT and UPDATE seed migrations (R9).
- The workflow-validator page summary listed a `resolver` property as required. The manifest has none. This is probably only for the custom configuration UI; `forge lint` on the real app will settle it.
- Where the Rovo action handler receives `accountId` (second argument vs `payload.context`), and whether an automation-triggered invocation can be told apart (R13, R15).
- Whether `context.extension.type` and `context.moduleKey` are present as assumed by `assertUiContext` and `assertCallbackScreen` for issuePanel, globalPage and adminPage. If missing, every resolver refuses (fail closed).
- Whether `asUser()` works inside a Rovo action (canBrowseAsUser fails closed if not).
- Forge SQL result-size and function time limits relevant to verifyAnchor (R19).
- `router.navigate({ target: 'module', moduleKey: 'safi-admin' })` for an adminPage target, and the icon glyph name.
- Whether `avi:jira:updated:issue` payloads include `issue.fields.issuetype` and `labels` (handleIssueUpdated relies on them to register runs; it falls back to getIssue only when `fields` is absent).
