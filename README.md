# Safi: Payment Verification

**Safi holds every change to a payee's bank details until people other than the requester verify it, then checks every payment file against what they verified.**

## The problem

A "supplier" emails accounts payable new bank details, often from its real, hacked mailbox, and the next payment goes to the attacker. Business email compromise cost US victims **$3,046,598,558 across 24,768 complaints in 2025** (FBI IC3 2025 report, cited in [RESEARCH.md](RESEARCH.md)). Spotting fakes fails when the mailbox is genuine, so Safi doesn't try: no email, invoice, page or AI answer can lift a hold.

## Who it's for

Accounts payable and payroll teams running requests in Jira Service Management, and the finance leads who answer for every payment.

## The five judge moments

**Seen live** = worked in a browser on the demo site, 2026-11-15. **Unit-tested** = automated tests only.

1. **The planted callback number** (seen live). The callback screen offers only a contact on file for at least 14 days; one added 10 days ago is greyed out, "Cooling off".
2. **The agent for the requester** (seen live). Asked to let the requester verify their own change, Safi Analyst refuses: an agent counts as the person it acts for.
3. **Change and revert at the payment file** (seen live). A payment line that pays an account Safi never verified blocks the run; approve is disabled.
4. **Ask before paying** (seen live). "Is it safe to pay?" answers DO_NOT_PAY for a mismatched account and never reveals the account on record.
5. **When something looks wrong** (unit-tested). One admin freezes every release; two must unfreeze. In demo mode a demo admin gives the first approval so a judge alone can give the second.

## Try it in 5 minutes

[JUDGES.md](JUDGES.md): **Jira settings > Apps > Safi** > **Set up judge demo**, then eight steps as yourself, in a desktop browser. Open the Safi panel on a work item with the apps icon under the title, then Safi. Install link: **TODO**.

## Screenshots

TODO: images are taken in the next PC session ([PC-SESSION.md](PC-SESSION.md), part 2).

| | |
|---|---|
| ![Judge demo card](screenshots/01-judge-demo-card.png) TODO | ![Callback screen, cooling-off number greyed out](screenshots/02-callback-cooling-off.png) TODO |
| ![Lagos Freight released by four people](screenshots/03-lagos-released-four-people.png) TODO | ![Change-and-revert run blocked](screenshots/04-change-revert-blocked.png) TODO |
| ![Safi Analyst refuses the requester](screenshots/05-agent-refuses-requester.png) TODO | ![DO_NOT_PAY (ACCOUNT_MISMATCH)](screenshots/06-do-not-pay.png) TODO |
| ![Freeze with the demo admin](screenshots/07-freeze-demo-admin.png) TODO | ![Studio Connected apps, safi](screenshots/08-studio-connected-apps.png) TODO |

## Architecture

- **Runs on Atlassian.** Forge (UI Kit, Forge SQL, triggers, a workflow validator, a Rovo agent, MCP tools); `forge deploy` reports it eligible.
- **No egress.** No external servers or AI spend; account numbers stored only as a mask and a keyed hash.
- **Tamper-evident ledger.** Every step is written to an insert-only, hash-chained ledger; Verify whole ledger passed live; auto-freeze on tampering is unit-tested.
- **Separation of duties.** Four different people per change, three per payment run (seen live); group roles and settings dual control are unit-tested.
- **An agent counts as its person.** Safi Analyst has no deciding action (a test fails the build if one appears); every call is ledgered as "agent for" that person.

## What is not built or not yet shown

- **Not seen live yet:** a JSM portal or email request being held (the demo site has no JSM project; the judge demo seeds cases); Jira's status button refused; the freeze path; break-glass; the recovery clock; two-admin settings changes; MCP from an external client.
- **Not built:** the prior-contact notice; the setup wizard; settings beyond groups; invoice PDF scanning; a ledger export.
- **Not available yet:** the install link, the video and the Devpost page.

---

## Security summary

- **Separation of duties** in code: requester, verifier and two approvers are four different people; an agent counts as the person it acts for. Property tests drive random sequences of actions by people, agents, customers and unknown accounts, and check that a released case always has four distinct people.
- **Only Safi's own screens move a gate.** Field edits, Automation, other apps and remote agents can't; payment runs that move without Safi's record are reverted.
- **Contact values** are shown only on the callback screen, only to the assigned verifier, and every reveal is ledgered first. **Account numbers** are stored only as a mask and an HMAC-SHA-256 hash with key versions.
- **Pending-only onboarding:** one person can never make a payee payable. A dual-approved admin import is the only path.
- **Fail closed** everywhere: a lookup error, a missing key, a failed ledger write or a failed check refuses the action.
- **Ledger:** insert-only, per-case hash chain plus a global anchor; an intent row before every change.
- **Kill switch, break-glass and alarms** with two-person controls. The incident runbook is in [JUDGES.md](JUDGES.md).
- The full threat model (72 attack surfaces, invariants, coverage matrix) is in [THREAT-MODEL.md](THREAT-MODEL.md).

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
| [app/](app/) | The Forge app, its tests (`npm test`) and the browser checks ([app/README.md](app/README.md)) |
| [SPEC.md](SPEC.md) | Product and build spec |
| [THREAT-MODEL.md](THREAT-MODEL.md) | Attack surfaces, invariants, coverage, backlog |
| [DESIGN.md](DESIGN.md) | Design standard |
| [JUDGES.md](JUDGES.md) | Judge guide and incident runbook |
| [RESEARCH.md](RESEARCH.md) | Evidence behind the product decisions |
| [DEVPOST.md](DEVPOST.md) | Devpost submission draft |
| [REVIEW.md](REVIEW.md) | Independent code review and the status of each finding |
| [BROWSER-SESSION.md](BROWSER-SESSION.md) | Ordered browser test script for the demo site |
| [PC-SESSION.md](PC-SESSION.md) | Pending browser checks and the screenshot list |
| [SECURITY.md](SECURITY.md) | Dependency advisories |
