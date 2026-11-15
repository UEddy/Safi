# Safi: Payment Verification

**Safi holds every change to a supplier's or employee's bank details until people who are provably not the requester call a contact already on file and two other people approve. Then it checks every payment file against that verified record before money moves.**

A Forge app for Jira Service Management, built for Atlassian Codegeist 2026 (Apps for Business Teams). It runs entirely on Atlassian: no egress, no external servers, no app-side AI spend.

> Screenshots are added after the browser checks on the demo site. Install link: added with the production deploy.

**Judges, step 1:** after installing, open **Jira settings > Apps > Safi** and press **Set up judge demo**. Safi creates seven sample cases and payment runs in a project you pick, and you try every moment alone, as yourself, in under 5 minutes. The full path with timings is in [JUDGES.md](JUDGES.md).

## Why this matters

Business email compromise cost US victims **$3,046,598,558 across 24,768 complaints in 2025**, about $123,000 per complaint (FBI IC3 2025 report). The most common move is simple: a "supplier" emails accounts payable with new bank details, and the next payment goes to the attacker. FinCEN describes criminals who "hack accounts and spoof domains to send familiar-looking messages seemingly from a trusted party" (FIN-2019-A005).

Accounts payable teams already run on Jira Service Management. Atlassian runs its own Accounts Payable Service Desk on it. Safi lives in that desk.

**We don't detect fraud. We make it irrelevant.** Safi never decides whether an email looks genuine. A perfect fraudulent email from a supplier's real, hacked mailbox is held exactly like a clumsy one, because nothing in an email, an invoice, a Confluence page or an AI answer can lift a hold.

## How it works

1. **Request.** A supplier or employee asks for a bank-detail change through the JSM portal or by email. Safi opens a case and puts the payee **on hold** automatically.
2. **Callback.** A verifier who is not the requester calls a contact that has been **on file for at least 14 days**. Numbers from the request, an email signature or an invoice are never offered. Showing the number is recorded in the ledger before it is shown.
3. **Two approvals.** Two more people, different from the requester and the verifier, approve with a stated meaning.
4. **Release.** Only then does Safi write the new verified account and lift the hold.
5. **Payment file gate.** Every payment run's CSV is checked line by line against the verified registry and hashed at approval. A line that pays an account Safi didn't verify, a file changed after approval, or a payee that is on hold or not active blocks the release. Initiator, approver and releaser are three different people.

Every step, by every person or agent, is written to an **insert-only, hash-chained ledger** with a global anchor, so a deleted, edited or forged entry is detected.

**Safi Analyst**, a Rovo agent, explains cases, checks who may take a role, and answers "is it safe to pay this account?". It has **no authority**: it has no approve, release, verify or registry-write action (a test fails the build if one appears), and an agent always counts as the person it acts for. Ask it to verify a change for the requester and it explains that it counts as the requester.

## The five moments

1. **The planted callback number.** A hacked supplier mailbox first changes the phone number, then asks for a bank change ten days later. The callback screen offers only the number on file for 400 days; the 10-day-old one is greyed out, "cooling off".
2. **The poisoned page and the agent for the requester.** A Confluence page says the new account is verified. The requester asks Safi Analyst to record the callback as confirmed. It can't: it counts as the requester.
3. **Change and revert at the payment file.** An insider edits the bank account in the ERP, exports tomorrow's payment file, and reverts the ERP. Safi blocks the release: the line pays an account the registry never verified.
4. **An AI client asks before it pays.** `is_safe_to_pay` answers `DO_NOT_PAY, ON_HOLD`, and the check is recorded on the vendor's ledger.
5. **When something looks wrong.** A tampered ledger freezes every release automatically. Two admins must agree to unfreeze. Break-glass lets two admins pay one urgent run, but only to accounts Safi already verified.

## Architecture

| Part | Forge module | What it does |
|---|---|---|
| Case panel | `jira:issuePanel` (UI Kit) | State, why it's held, the five steps, the people, one primary action, the activity ledger |
| Safi page | `jira:globalPage` (UI Kit) | **My callbacks** (guided callback script) and **Registry** (read-only) |
| Admin page | `jira:adminPage` (UI Kit) | Release freeze, alarms, break-glass, dual-approved payee import, self-test |
| Payment-run gate | `jira:workflowValidator` + in-code hold (`trigger`) | Jira's status follows only what Safi recorded; anything else is moved back |
| Intake and tamper | `trigger` on created and updated work items | Opens cases, registers payment runs, reverts unrecorded transitions |
| Hourly check | `scheduledTrigger` | Verifies the whole ledger; a failure raises an alarm and freezes releases |
| Safi Analyst | `rovo:agent`, 4 GET `action`s, `rovo:skill` `sod-actor-check` | Explains and checks; never decides |
| MCP tools | `rovo:mcp` (`is-safe-to-pay`, `get-case-status`) | Read-only tools for Rovo Studio agents and external AI clients; descriptions pinned by a test |
| Storage | Forge SQL | Registry, cases, payment runs, the ledger and its anchor |

Scopes: `read:jira-work`, `write:jira-work`, `read:jira-user`, `read:servicedesk-request`, `read:chat:rovo` today; the full frozen list is in [SPEC.md](SPEC.md) section 6.3. No Confluence or Teamwork Graph scopes: context is never evidence.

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
| [SECURITY.md](SECURITY.md) | Dependency advisories |
