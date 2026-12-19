<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/safi-mark-dark.svg">
    <img src="assets/brand/safi-mark.svg" alt="" width="40" height="40" align="absmiddle">
  </picture>
  Safi: Payment Verification
</h1>

**When someone asks accounts payable to change a supplier's bank details, Safi holds every payment to that supplier until people other than the requester have verified the change. AI agents can't get around it.**

**The problem.** A supplier's real but hacked mailbox emails new bank details, and the next payment goes to the attacker. The email is genuine, so spotting fakes doesn't work. Business email compromise cost US victims **$3,046,598,558 across 24,768 complaints in 2025** (FBI IC3 2025 report). Attackers now use AI agents too, and some reached privileged access in under three hours ([FBI FLASH-20261113-001](https://www.ic3.gov/CSA/2026/261113.pdf)). Once they are inside an AP mailbox or a Jira account, changing a payee is how they cash out.

**Who it's for.** Accounts payable and payroll teams that take bank-detail requests in Jira Service Management, and the finance leads who answer for every payment run.

**What it does.** The change request is held the moment it arrives. Someone other than the requester calls a contact that has been on file for at least 14 days, never a number from the email. Two more people approve, so four different people touch every change. Only then does the new account become payable, and every payment file is checked line by line against the verified accounts before anyone can approve it.

**Three things only Safi does.** Callbacks and dual approval are long-standing practice; these are not:
1. **An AI agent counts as the person it acts for.** If you requested a change, your agent can't verify or approve it.
2. **Other AI agents ask Safi before paying.** Any Rovo agent can add Safi's read-only MCP tool and get PAY or DO_NOT_PAY, never the account on record.
3. **The ledger freezes releases by itself.** If any entry in Safi's hash-chained ledger is edited, deleted or forged, every release stops until two admins unfreeze.

**How it answers "Build with context. Ship with confidence."** Safi keeps two kinds of context apart. *Claimed* context is anything someone or something says: an email, the request text, an invoice, a Confluence page, an AI's answer. *Verified* context is Safi's registry and its logged callbacks and approvals. People and agents can read both, but only verified context can release money. That is what lets a finance team, and the agents working for it, pay with confidence.

## The three new things, and where to see them

1. **An agent counts as the person it acts for.** Safi Analyst never takes a deciding role, and when it acts for you, Safi treats it as you: if you requested a change, your agent can't verify it. Seen live (2026-11-15). **Where:** JUDGES.md judge path, step 4 (item 5, Dormant Paper, then Rovo chat).
2. **Other AI agents ask Safi before paying.** Any agent built in Rovo Studio can add Safi's read-only **Is it safe to pay** tool (`mcp-is-safe-to-pay`, from Safi's `rovo:mcp` module) and get PAY or DO_NOT_PAY with a reason, never the account on record. Every question is written to Safi's ledger as "an AI agent over MCP, for <person>". Seen live on the demo site (2026-11-17 and 2026-11-20, and in the video from 2:04): a Rovo Studio agent got DO_NOT_PAY (ACCOUNT_MISMATCH), and the Registry showed the ledger entry. Not yet called from a client outside Atlassian. **Where:** JUDGES.md, "A payment agent asks Safi first (Rovo Studio)".
3. **The ledger freezes releases by itself.** Safi checks its hash-chained ledger every hour. If an entry was edited, deleted or forged, Safi raises the alarm "Ledger check failed" and freezes every release, and two admins must unfreeze. In demo mode a judge can trigger it: **Run tamper drill** edits one entry in a copy of a demo case's ledger, and Safi's real check catches it and freezes. Seen live (2026-11-17, and in the video from 2:18): automatic freeze with a Drill tag, unfrozen by two admins, whole ledger still intact. **Where:** admin page, card **Release freeze** > **Tamper drill**, then tab **Alarms**.

## The five judge moments

**Seen live** = worked in a browser on the demo site (2026-11-15 to 2026-11-22). **Unit-tested** = automated tests only.

1. **The planted callback number** (seen live). The callback screen offers only a contact on file for at least 14 days; one added 10 days ago is greyed out, "Cooling off". (The video was recorded a few days after setup, so it shows that number at 13 days, 1 day left; **Refresh demo dates** sets it back to 10.)
2. **The agent for the requester** (seen live). Asked to let the requester verify their own change, Safi Analyst refuses: an agent counts as the person it acts for.
3. **Change and revert at the payment file** (seen live). A payment line that pays an account Safi never verified blocks the run; approve is disabled.
4. **Ask before paying** (seen live). "Is it safe to pay?" answers DO_NOT_PAY for a mismatched account and never reveals the account on record.
5. **When something looks wrong** (seen live). One admin freezes every release; two must unfreeze. In demo mode a demo admin gives the first approval so a judge alone can give the second.

## Try it in about 5 to 6 minutes

[JUDGES.md](JUDGES.md): **Jira settings > Apps > Safi** > **Set up judge demo**, then eight steps as yourself, in a desktop browser. Short on time? Near the top of JUDGES.md is a 3-minute path through the four moments only Safi has. Open the Safi panel on a work item with the apps icon under the title, then Safi. **[Install Safi](https://developer.atlassian.com/console/install/616c9bcf-d309-4158-981d-807a1d777f8e?signature=AYABeHp%2BzUA6nXCxWBmYZphETO0AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBYgTlnLU%2FWKj3IH49jVdP4gAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFehPkCDyJdjNQqjvAIBEIA7pIGK%2FvAnldyFp4CSbgpyDFjJVrHOVXVorbpVe6l7lxuszZmqNXoqQUe9ASICM7BVywiKBl4Rlya6bLUAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgErh1kxaBXt1N56mOQQOZg%2FAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMOE8RkpRqbuAUqvWNAgEQgDt%2FZXNGI%2BRsvx49v1LOjV3vWQ5KQYA9BhTp6r9Uq8wGuf6AfDMfkOVdDRhbz%2FQw7Dd3onn42QySj9V%2BogAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAazxWvEgMDkgadzW53W9el0AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyYvMtn0Bui8dcDbRwCARCAO8NYv%2BODk9rU7CHUWgm8Cm2iUVkvtYleiFmPh6op9XiuYbIlV8noovu3VY2C0Ezdfx3Dnue3O8fReVGLAgAAAAAMAAAQAAAAAAAAAAAAAAAAABxQk4JxfLlNoMaubTElGJT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJNKs6zMX4s6dJ2KAsUi6tWI0hSX0N9TiMU5wFjZQAHqF01s5IG8jrFesCi2VqMYEfr8520jeP51CqoQY5gwm8bbvY%3D&product=jira)** (Jira Cloud; a site admin installs it). If a Safi page shows only grey placeholder bars for more than 30 seconds, reload it. This can happen the first time a Safi page opens after a quiet period. No Rovo on your site (Jira Free, or a personal email domain)? Every step except 4, 6 and 6b works without it; JUDGES.md "Start here" says where to see those three.

## Screenshots

From the demo video (production app, demo site). In the last one the case is released but the payee still shows **On hold**: Safi lifts a payee's hold only when no other case on that payee is still open, and since 2.22.0 the panel says so in words ("Still held: 1 other open case for this payee").

| | |
|---|---|
| ![A JSM portal request held: the Safi panel's red Held banner on AP-2](screenshots/safi-01-held-payee-change.png) | ![The callback screen: the 13-day number greyed out, cooling off, can't be called](screenshots/safi-02-callback-screen.png) |
| ![The record on AP-2: Checked who may take a role, Refused, by a Rovo agent using Safi's actions, for Eddy Hamez, tagged Agent for person](screenshots/safi-03-agent-record.png) | ![The Registry: Northwind's last safe-to-pay check, DO_NOT_PAY ACCOUNT_MISMATCH, by an AI agent over MCP, for Eddy Hamez](screenshots/safi-04-registry-mcp-record.png) |
| ![Released: the new account verified and recorded, by four different people](screenshots/safi-05-released.png) | |

## Architecture

- **Runs on Atlassian.** Forge (UI Kit, Forge SQL, triggers, a workflow validator, a Rovo agent, MCP tools); `forge deploy` reports it eligible.
- **No egress.** No external servers or AI spend; account numbers stored only as a mask and a keyed hash.
- **Tamper-evident ledger.** Every step is written to an insert-only, hash-chained ledger; Verify whole ledger passed live; the automatic freeze on a failed ledger check was seen live through the tamper drill.
- **Separation of duties.** Four different people per change, three per payment run (seen live); group roles and settings dual control are unit-tested.
- **An agent counts as its person.** Safi Analyst has no deciding action (a test fails the build if one appears); every call is ledgered as "agent for" that person.

## What is not built or not yet shown

- **Seen live on the production app:** a JSM portal request held within seconds (AP-2, 2026-11-20: created 17:40:12 UTC, held 17:40:17 UTC by Safi's log); Jira's own status button refused by the workflow validator, for both Approved and Released (a test project, 2026-11-22, and in the video from 1:54).
- **Not seen live yet:** a JSM email request being held; break-glass; the recovery clock; two-admin settings changes; Safi's MCP tools called from a client outside Atlassian (a Rovo Studio agent has called them on the demo site).
- **Not built:** the setup wizard; settings beyond groups; invoice PDF scanning; a ledger export.
- **Not pursued:** notifying the contact on file before a change; the callback to a contact on file for 14 days is the control.

---

## How Safi differs from existing tools

Read on 2026-11-15 from public pages (sources below); most are the vendors' own descriptions, not independent tests. "Not in their public material" means we didn't find it there, not that it doesn't exist.

| Tool | What it does | Where Safi differs |
|---|---|---|
| **Eftsure** (payee verification) | Verifies a payee's bank details through a bank link or a call from its analysts, on a phone number it sources independently, not one from emails or invoices [1] | Overlap: an independent callback. Eftsure's independent number source is stronger than Safi's rule, which only allows contacts already on file for 14 days. Safi runs the callback inside Jira by the customer's own people, with no data leaving Atlassian |
| **Trustpair** (account validation) | Checks that an account exists and belongs to the vendor, using bank data in 200+ countries, and monitors vendor data for changes; a third-party listing says it also screens the outbound payment file before release [2][3] | Overlap: the payment-file check. Safi has no bank data; it binds the approved file to its hash and to the verified-account snapshot, and requires three different people to create, approve and release a run |
| **PaymentWorks** (supplier onboarding) | Verifies new or changed bank details at submission, reviewed by a fraud operations team [4] | Safi holds the change inside the AP desk until people other than the requester verify it; there is no external review team |
| **Confirmation of Payee (UK) and Verification of Payee (EU)** | The paying bank checks that the payee name matches the account before a payment (EU: Regulation (EU) 2024/886, mandatory from 9 October 2025) [5][6] | Complementary: it checks the payee name against the account at payment time [5]; it doesn't hold a change of bank details, or check who asked for the change and who verified it |
| **Jira Service Management approvals, and approval apps on the Atlassian Marketplace** | Approval steps with several approvers and a required number of approvals [7]; some apps add a separation-of-duties rule so people can't approve what they added or assigned [8] | Safi's rules count an AI agent as the person it acts for (not in their public material); its activity is a hash-chained ledger that freezes releases on tampering (not in their public material) |
| **MCP for AI agents** | An Eftsure MCP integration has been proposed, not confirmed as shipped [9] | Safi's `is-safe-to-pay` is a read-only MCP tool today: match or no match, never the stored account, every call ledgered as the agent for its person (seen live from a Rovo Studio agent, 2026-11-17; not yet from a client outside Atlassian) |

What Safi does **not** do that some of these do: check accounts against bank data, source phone numbers independently, or offer indemnification.

Sources:
[1] https://www.eftsure.com/vendor-information/
[2] https://trustpair.com/products/account-validation/
[3] https://erpresearch.com/erp-add-ons/fraud-risk/trustpair
[4] https://help.paymentworks.com/knowledge-base/bank-verification-status-for-customers-not-on-payments
[5] https://www.experian.co.uk/blogs/latest-thinking/guide/verification-of-payee/
[6] https://www.netcetera.com/stories/news/reducing-fraud-by-verification-of-payee.html
[7] https://confluence.atlassian.com/adminjiraserver104/configuring-jira-service-management-approvals-1527942701.html
[8] https://marketplace.atlassian.com/apps/1065963381
[9] https://github.com/anthropics/financial-services/issues/265

## Security summary

**Privacy:** what Safi stores, where, and what it never does: [PRIVACY.md](PRIVACY.md).

- **Separation of duties** in code: requester, verifier and two approvers are four different people; an agent counts as the person it acts for. Property tests drive random sequences of actions by people, agents, customers and unknown accounts, and check that a released case always has four distinct people.
- **Only Safi's own screens move a gate.** Field edits, Automation, other apps and remote agents can't; payment runs that move without Safi's record are reverted.
- **Contact values** are shown only on the callback screen, only to the assigned verifier, and every reveal is ledgered first. **Account numbers** are stored only as a mask and an HMAC-SHA-256 hash with key versions.
- **Pending-only onboarding:** one person can never make a payee payable. A dual-approved admin import is the only path.
- **Fail closed** everywhere: a lookup error, a missing key, a failed ledger write or a failed check refuses the action.
- **Ledger:** insert-only, per-case hash chain plus a global anchor; an intent row before every change.
- **Kill switch, break-glass and alarms** with two-person controls. The incident runbook is in [JUDGES.md](JUDGES.md).
- npm audit lists 13 findings, all in the Forge SDK's transitive dependencies; none is loaded at runtime (evidence in [THREAT-MODEL.md](THREAT-MODEL.md) E2; `runtime-deps.test.js` guards it).
- The full threat model (73 attack surfaces, invariants, coverage matrix) is in [THREAT-MODEL.md](THREAT-MODEL.md).

## Known limitations

- A deepfake voice or a hijacked phone line answering the number on file can pass the callback. Two other people still approve, and the payment file is still bound to the registry.
- Four colluding people, or an admin who makes a collaborator eligible, can get a change through.
- Payments made outside a Safi-gated payment run, QR codes or links on invoices, and files edited after release on the way to the bank are outside what Safi can see.
- Customer refunds and escrow or closing wires are out of scope.
- Nothing is enforced after the app is uninstalled.
- Invoice PDFs aren't scanned (CSV invoices only).
- A remote agent writing as a user is refused, not attributed.
- The workflow validator must be added to the payment-run workflow by an admin (one manual step, guided in JUDGES.md).

## Repository

| Path | What |
|---|---|
| [app/](app/) | The Forge app and its 511 tests (`npm test`); developer notes in [app/README.md](app/README.md) |
| [SPEC.md](SPEC.md) | Product and build spec |
| [THREAT-MODEL.md](THREAT-MODEL.md) | Attack surfaces, invariants, coverage, backlog |
| [DESIGN.md](DESIGN.md) | Design standard |
| [JUDGES.md](JUDGES.md) | Judge guide and incident runbook |
| [SECURITY.md](SECURITY.md) | Dependency advisories |
