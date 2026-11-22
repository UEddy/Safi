# Safi: Payment Verification (Devpost draft)

Draft of every Devpost field, updated 2026-11-22 (production 2.21.0; browser results from PC-SESSION.md sessions 2 to 13 and 15, and the recording sessions of 2026-11-20 and 2026-11-21). **Rule for this draft: claim only what is built and tested.** Where something is built but not yet seen working in a browser, it says so. Before submitting, re-read every line against PC-SESSION.md and delete or reword anything that didn't pass.

UNVERIFIED: the exact field list and character limits of the Codegeist 2026 submission form. The fields below are the ones Eddy listed; check them against the live form before pasting.

Placeholders to fill before submitting: `[VIDEO LINK]`, `[SCREENSHOTS]`. The install link is filled in (Links).

---

## Project name

Safi: Payment Verification

## Tagline

Safi gives finance teams, and the AI agents working for them, the verified context to pay decisively. Only verified context can release money.

(Short alternative: "We don't detect payment fraud. We make it irrelevant.")

## Inspiration

Paying a supplier takes context: which account was verified, who asked for the change, and who checked it. Accounts payable is flooded with context that only claims things: an email with new bank details, an invoice, a note on a ticket. Business email compromise lives in the gap between the two. It cost US victims $3,046,598,558 across 24,768 complaints in 2025, about $123,000 per complaint (FBI IC3 2025 report). The most common move needs no malware: a "supplier" emails accounts payable with new bank details, and the next payment goes to the attacker. FinCEN describes criminals who "hack accounts and spoof domains to send familiar-looking messages seemingly from a trusted party" (FIN-2019-A005).

Most defences try to spot the fake email. That fails exactly when it matters most: when the email really does come from the supplier's own, hacked mailbox. We wanted the opposite: a process where it doesn't matter how convincing the email is, because only verified context can release a payment, and what a request claims is never verified context.

Accounts payable teams already run on Jira Service Management (Atlassian runs its own Accounts Payable Service Desk on it), so Safi lives in that desk instead of asking AP to adopt another tool.

## What it does

Safi is a Forge app for Jira Service Management that keeps two kinds of context apart: what a request claims, and what has actually been verified. A request's text, an email, an invoice or a Confluence page is never evidence. Only Safi's registry records and its logged verification events are, and only they can release money. The same verified context answers the AP team in the desk and the AI agents working for them ("is it safe to pay?"); an agent counts as the person it acts for and never decides. When a supplier or employee asks to change their bank details:

1. **Hold.** Safi opens a case and puts the payee on hold automatically, whether the request came through the portal (seen live) or by email (built and unit-tested, not yet seen live).
2. **Callback.** A verifier who is not the requester calls a contact that has been on file for at least 14 days. A number from the request, an email signature or an invoice is never offered, and a contact added recently is greyed out as "cooling off". Every reveal of a contact value is written to the ledger before it is shown.
3. **Two approvals.** Two more people, different from the requester and the verifier, approve with a stated meaning.
4. **Release.** Only then does Safi write the newly verified account to its registry and lift the hold.
5. **Payment-file gate.** Every payment run's CSV is checked line by line against the verified registry and hashed when it is approved. A line paying an account Safi never verified, a file changed after approval, or a payee on hold blocks the release. Initiator, approver and releaser must be three different people. A Jira workflow validator enforces this, and an in-code hold moves back any payment run that reaches Approved or Released without Safi's record.

Around that core:

- **An agent with no authority.** Safi Analyst, a Rovo agent, explains cases, checks who may take a role, and answers "is it safe to pay this account?". It has no approve, release, verify or registry-write action, and a test fails the build if one is added. An agent always counts as the person it acts for: ask it to confirm a callback for the requester and it explains that it counts as the requester.
- **MCP tools for other AI agents.** A `rovo:mcp` module exposes two read-only tools, `is-safe-to-pay` and `get-case-status`. They answer match or no match only, never return an account number or contact value, and every call is written to the ledger as the agent acting for the person asking. The tool descriptions are pinned by a hash test, so a silent change fails the build.
- **A tamper-evident ledger.** Every step, by every person or agent, goes to an insert-only, hash-chained ledger with a global anchor, so a deleted, edited or forged entry is detected. An hourly check verifies the whole ledger. If it fails, every release freezes automatically.
- **Two-person controls.** One admin can freeze releases, but two must agree to lift the freeze. Break-glass lets two admins pay one urgent run, only to accounts Safi already verified. Alarms need two acknowledgements.
- **A recovery clock.** When a payment is reported as already sent to a wrong account, a named person starts a 72-hour countdown. Safi drafts the bank recall request (asking for a recall or reversal and a Hold Harmless Letter or Letter of Indemnity, as FBI IC3 guidance advises), the IC3 complaint checklist and an internal notice. Safi sends nothing itself; a human sends each one and marks it done. An overdue clock raises an alarm.
- **A health check** on the admin page. It shows every control's state and, for anything that isn't OK, what Safi refuses until it is fixed. Where Forge can't see the answer (whether the validator is attached, whether Rovo is on), it says "Check by hand" and explains how.
- **Judge mode.** On a site with no real Safi data, one press of **Set up judge demo** creates seven sample cases and payment runs through the real services, so a judge can try every moment alone, as themselves, in about 5 to 6 minutes. Sample people are a separate kind that only the seeder can create, and demo mode switches off for good after the first real import.

## How it fits Codegeist 2026 (part of "What it does")

[Verified by Eddy against the live Codegeist 2026 page, 2026-11-21: the theme, the category and the two prize names quoted below.]

The theme is "Build with context. Ship with confidence." Safi's context is the verified kind: registry records and logged verification events, kept apart from what a request claims, so a finance team can pay with confidence. We enter Apps for Business Teams, "Give business teams the context to act decisively": AP and finance teams act on one question, whether an account is verified and safe to pay, and Safi answers it from the record. For Best Agents: Safi Analyst is a `rovo:agent`, and its read-only actions are tools other Rovo agents can add too (on 2026-11-17 a Rovo Studio agent, Payment runner, answered DO_NOT_PAY through the action tool "For Safi Analyst: Is it safe to pay", PC-SESSION.md P19; the judge path and the video, from 2:04, use Safi's MCP tool **Is it safe to pay** instead); no agent can approve, release, sign, verify or write the registry. For Best app with Atlassian MCP: Safi's Forge app exposes a `rovo:mcp` server with two read-only tools, `is-safe-to-pay` and `get-case-status`, seen live from a Rovo Studio agent (2026-11-17) and logged as "an AI agent over MCP, for" the person asking.

## How Safi differs from existing tools (part of "What it does")

Read from public pages (sources below): Trustpair's own pages on 2026-11-21; the others on 2026-11-15 (Eftsure's site could not be re-read on 2026-11-21). Most are the vendors' own descriptions, not independent tests. "Not in their public material" means we didn't find it there, not that it doesn't exist.

| Tool | What it does | Where Safi differs |
|---|---|---|
| **Eftsure** (payee verification) | Verifies a payee's bank details through a bank link or a call from its analysts, on a phone number it sources independently, not one from emails or invoices [1] | Overlap: an independent callback. Eftsure's independent number source is stronger than Safi's rule, which only allows contacts already on file for 14 days. Safi runs the callback inside Jira by the customer's own people, with no data leaving Atlassian |
| **Trustpair** (account validation) | Validates bank account ownership for vendors requesting bank changes, in 190 countries; monitors the vendor database continuously; analyses payment files; offers "4-eyes" validation workflows and traceability. It runs as its own web app, through an API and through 20+ connectors such as SAP, Oracle ERP Cloud and Coupa [2][3] | Overlap: bank-change checks, payment-file checks, two-person workflows. Safi has no bank data. It works inside the Jira Service Management desk where the request arrives, enforces separation of duties in the Jira workflow, and binds the approved file to its hash and the verified-account snapshot. Jira, AI agents and MCP were not in the Trustpair pages read [2][3] |
| **PaymentWorks** (supplier onboarding) | Verifies new or changed bank details at submission, reviewed by a fraud operations team [4] | Safi holds the change inside the AP desk until people other than the requester verify it; there is no external review team |
| **Confirmation of Payee (UK) and Verification of Payee (EU)** | The paying bank checks that the payee name matches the account before a payment (EU: Regulation (EU) 2024/886, mandatory from 9 October 2025) [5][6] | Complementary: it checks the payee name against the account at payment time [5]; it doesn't hold a change of bank details, or check who asked for the change and who verified it |
| **Jira Service Management approvals, and approval apps on the Atlassian Marketplace** | Approval steps with several approvers and a required number of approvals [7]; some apps add a separation-of-duties rule so people can't approve what they added or assigned [8] | Safi's rules count an AI agent as the person it acts for (not in their public material); its activity is a hash-chained ledger that freezes releases on tampering (not in their public material) |
| **MCP for AI agents** | An Eftsure MCP integration has been proposed, not confirmed as shipped [9] | Safi's `is-safe-to-pay` is a read-only MCP tool today: match or no match, never the stored account, every call ledgered as the agent for its person (seen live from a Rovo Studio agent, 2026-11-17; not yet from a client outside Atlassian) |

What Safi does that these tools don't, in their public material: it works inside the Jira Service Management desk where the bank-change request arrives; it enforces separation of duties in the Jira workflow (four different people for a bank change, three for a payment run); it counts an AI agent as the person it acts for; it lets other agents ask before paying, over MCP; and it keeps a hash-chained ledger that freezes releases on tampering.

What Safi does **not** do that some of these do: check accounts against bank data, source phone numbers independently, or offer indemnification.

Sources:
[1] https://www.eftsure.com/vendor-information/
[2] https://trustpair.com/ and https://trustpair.com/platform/vendor-onboarding/ (read 2026-11-21)
[3] https://trustpair.com/platform/payment-security/ and https://trustpair.com/connect/ (read 2026-11-21)
[4] https://help.paymentworks.com/knowledge-base/bank-verification-status-for-customers-not-on-payments
[5] https://www.experian.co.uk/blogs/latest-thinking/guide/verification-of-payee/
[6] https://www.netcetera.com/stories/news/reducing-fraud-by-verification-of-payee.html
[7] https://confluence.atlassian.com/adminjiraserver104/configuring-jira-service-management-approvals-1527942701.html
[8] https://marketplace.atlassian.com/apps/1065963381
[9] https://github.com/anthropics/financial-services/issues/265

## How we built it

- **Forge, Runs on Atlassian.** No egress, no external servers, no app-side LLM spend. `forge deploy` reports the app as eligible for the Runs on Atlassian program (production 2.21.0, 2026-11-22, DEPLOY.md).
- **Modules:** `jira:issuePanel` (case panel), `jira:globalPage` (callback screen and registry), `jira:adminPage` (controls, import, recovery, health, self-test), `jira:workflowValidator` (payment-run gate), `trigger` on created and updated work items (intake and tamper detection), `scheduledTrigger` (hourly ledger check and recovery clocks), `rovo:agent` with four GET actions, a `rovo:skill` for the separation-of-duties check, and `rovo:mcp`.
- **UI Kit** (`@forge/react`) and Atlassian Design System tokens, light and dark themes, nothing loaded from outside.
- **Forge SQL** (TiDB) for the registry, cases, payment runs, controls and the ledger, with numbered migrations and an in-app self-test that runs the SQL on the real database.
- **An actor engine** that classifies every caller as a human, an agent acting for a human, an external customer, Safi itself or unknown, and enforces separation of duties on the accountable human, not the account that made the call.
- **Account numbers** are stored only as a mask and an HMAC-SHA-256 hash with versioned keys.
- **Five scopes**, frozen before the first production deploy: `read:jira-work`, `write:jira-work`, `read:jira-user`, `read:servicedesk-request`, `read:chat:rovo`. No Confluence or Teamwork Graph scopes, because context is never evidence. We deliberately left out `manage:jira-configuration`, even though it would let Safi read its own validator setup.
- **Testing:** 337 automated tests in 87 suites, including property tests that drive random sequences of actions by people, agents, customers and unknown accounts and check that a released case always has four distinct people. For every gate rule we planted a bug and confirmed a test fails, then restored the code. A threat model ([THREAT-MODEL.md](THREAT-MODEL.md)) maps 72 attack surfaces to the tests that cover them.
- **Dependencies:** only Atlassian's Forge packages and React at runtime; `yaml` for tests.

## Challenges we ran into

- **Making "only Safi can move a gate" true.** Jira lets field edits, Automation and other apps change a work item. We combined a workflow validator with an in-code hold: any payment run that reaches Approved or Released without Safi's record is moved back and the move is logged as tampering.
- **Agents and separation of duties.** "The agent did it" can't be a loophole. Every action resolves to an accountable human, and an agent acting for the requester is treated as the requester. Getting this right across Rovo actions, MCP calls and triggers took most of the actor engine's tests.
- **Writing atomically on a database without transactions across services.** Every change writes an intent row first, so a half-finished change is visible and the ledger never claims something that didn't happen.
- **Knowing what Forge can't tell us.** Without `manage:jira-configuration` Safi can't read whether its validator is attached, and no API says whether Rovo is enabled. Rather than claim health it can't see, the health check shows evidence ("the validator last ran 3 hours ago") or "Check by hand".
- **Local tests versus TiDB.** Tests run on SQLite; Forge SQL is TiDB. We added an in-app self-test so the SQL is proven on the real database, not just locally.
- **Demo mode without a backdoor.** Judges have one admin, but real onboarding needs two. Demo mode is the single exception, it ends for good after the first real import, and demo people are a kind of actor no other code path can create.

## Accomplishments that we're proud of

- A perfect fraudulent email from a supplier's real mailbox is held exactly like a clumsy one. Nothing in an email, an invoice, a Confluence page or an AI answer can lift a hold.
- An AI agent that is useful and provably powerless: the build fails if it gains an approve, release, verify or registry-write action.
- An AI-to-AI safety check: another agent can ask `is-safe-to-pay` before it pays, and the question itself is recorded in a hash-chained ledger.
- Fail-closed everywhere: a failed lookup, a missing key, a failed ledger write or a failed check refuses the action instead of guessing.
- A judge can see the main attack patterns stopped on their own site in about 5 to 6 minutes, without a second account.

## What we learned

- The strongest control isn't the cleverest detector; it's a rule that makes the attacker's best content worthless.
- "Who is accountable for this action?" is a more useful question than "which account made this call?", especially once agents act for people.
- Being honest about what an app can't see (the health check's "Check by hand") builds more trust than a green screen that might be wrong.
- Forge's Runs on Atlassian constraints pushed good security decisions: no egress meant no data leaving the site and no external AI spend.

## What's next for Safi

- Run judge path steps 4, 6, 6b, 7 and 8 on a clean site that has Rovo (a fresh Standard trial installed from the link passed the other steps, 2026-11-20).
- Health check items not built yet: workflow condition present, request types present, MCP external access, and the `forge eligibility` result.
- Invoice PDF scanning (today Safi checks CSV payment files only).
- Attributing remote agents that write as a user, instead of only refusing them.
- More payment-file formats beyond CSV.

## Known limitations (state these on the page)

- **What has and hasn't been seen in a browser (2026-11-15 to 2026-11-22).**
  - **Seen on the production app:**
    - judge path steps 2 to 8, including the freeze, the demo admin's 1 of 2 and unfreezing;
    - the self-test (12 of 12);
    - the tamper drill freezing releases by itself;
    - all five attack drills reading Blocked;
    - the prompt-injection item answered from records;
    - a Rovo Studio agent calling Safi's MCP tool, with the call in the ledger;
    - installing from the shared link on a fresh site, where steps 2, 3, 5 and 5b passed;
    - a JSM portal request held within seconds (AP-2, 2026-11-20: created 17:40:12 UTC, held 17:40:17 UTC by Safi's log);
    - Jira's own status button refused by the workflow validator, for both Approved and Released (a test project, 2026-11-22);
    - a payment file swapped on an existing run: the panel re-checked the new file and blocked it (2026-11-22).
  - **Not yet seen in a browser:** a request arriving by email, the recovery clock, break-glass, a two-admin settings change, and Safi's MCP tools called from a client outside Atlassian. [Update this line after each browser session.]
- A deepfake voice or a hijacked phone line answering the number on file can pass the callback. Two other people still approve, and the payment file is still bound to the registry.
- Four colluding people, or an admin who makes a collaborator eligible, can get a change through.
- Payments made outside a Safi-gated payment run, QR codes or links on invoices, and files edited after release on the way to the bank are outside what Safi can see.
- Customer refunds and escrow or closing wires are out of scope.
- Nothing is enforced after the app is uninstalled.
- A remote agent writing as a user is refused, not attributed.
- An admin must add the workflow validator to the payment-run workflow by hand (one step, guided in JUDGES.md).
- Forge panels don't render in the Jira mobile app; use a desktop browser.
- Rovo isn't included on Jira Free, and an admin turns it on for paid plans; judge steps 4, 6 and 6b need it (JUDGES.md).
- The recovery clock's 72 hours is Safi's own urgency deadline, not an IC3 rule. IC3's Recovery Asset Team works on complaints that meet "established thresholds", which are not published.
- Safi's MCP tools have been called from a Rovo Studio agent (2026-11-17); calling them from a client outside Atlassian, such as Claude Code, is documented in JUDGES.md but not yet tested.

## Built with

atlassian-forge, forge-ui-kit, forge-sql, tidb, rovo, model-context-protocol, jira-service-management, jira, javascript, node.js, react, hmac-sha-256

## Links

- Install link: https://developer.atlassian.com/console/install/616c9bcf-d309-4158-981d-807a1d777f8e?signature=AYABeHp%2BzUA6nXCxWBmYZphETO0AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBYgTlnLU%2FWKj3IH49jVdP4gAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFehPkCDyJdjNQqjvAIBEIA7pIGK%2FvAnldyFp4CSbgpyDFjJVrHOVXVorbpVe6l7lxuszZmqNXoqQUe9ASICM7BVywiKBl4Rlya6bLUAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgErh1kxaBXt1N56mOQQOZg%2FAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMOE8RkpRqbuAUqvWNAgEQgDt%2FZXNGI%2BRsvx49v1LOjV3vWQ5KQYA9BhTp6r9Uq8wGuf6AfDMfkOVdDRhbz%2FQw7Dd3onn42QySj9V%2BogAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAazxWvEgMDkgadzW53W9el0AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyYvMtn0Bui8dcDbRwCARCAO8NYv%2BODk9rU7CHUWgm8Cm2iUVkvtYleiFmPh6op9XiuYbIlV8noovu3VY2C0Ezdfx3Dnue3O8fReVGLAgAAAAAMAAAQAAAAAAAAAAAAAAAAABxQk4JxfLlNoMaubTElGJT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJNKs6zMX4s6dJ2KAsUi6tWI0hSX0N9TiMU5wFjZQAHqF01s5IG8jrFesCi2VqMYEfr8520jeP51CqoQY5gwm8bbvY%3D&product=jira
- Video: `[VIDEO LINK]`
- Repository and judge guide: README.md and JUDGES.md
- Screenshots: `[SCREENSHOTS]`
