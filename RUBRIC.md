# Safi: Payment Verification

**Codegeist 2026 rubric tracker.** Target: **9.5 / 10 on every criterion (95% total).** Updated after every milestone, with evidence. Companion to [SPEC.md](SPEC.md) (product), [THREAT-MODEL.md](THREAT-MODEL.md) (security) and [DESIGN.md](DESIGN.md) (design standard).

## How judging works

Stage Two judges score "the following equally weighted criteria" (Codegeist 2026 rules, https://codegeist2026.devpost.com/rules, VERIFIED 2026-11-14), so each is 20% of the total. Ties are broken on Technological Implementation first (RESEARCH.md C15). The rules' questions, quoted:

| Criterion | Weight | The judges' question |
|---|---|---|
| Technological Implementation | 20% | "Does the app feel like a genuine, working, non-trivial implementation when tested, not just a shallow wrapper or a single hardcoded demo path?" |
| Design | 20% | "Does the project deliver a complete, coherent product experience" and not "just a technical proof of concept?" |
| Potential Impact | 20% | "Does the project make a credible, specific case for solving a real problem for a real audience" and "does the solution actually address that problem based on what's demonstrated?" |
| Innovation | 20% | "How creative and novel is the concept and does the project differ from existing concepts?" |
| Presentation | 20% | "Does the video clearly demonstrate the project working end-to-end? Does the pitch communicate what problem is solved, who it's for, and why it matters? Is the overall presentation easy to follow?" |

**Scoring note:** a self-score is our honest estimate of what a judge would give **if they tested the product today**, not the plan. Evidence must be something a judge could see.

## Scoreboard

| Criterion | Target | Now | Last update | Evidence for "now" |
|---|---|---|---|---|
| Technological Implementation | 9.5 | 6.8 (was 6.5) | 2026-11-14, threat-model backlog build | Everything in the week 2 row, plus pending-only onboarding with a dual-approved import, demo mode, HMAC key versioning, intent rows before every change, release freeze with automatic engage on a failed hourly ledger check, break-glass, alarms, and seeded property tests for INV1, INV2 and INV4. 220 tests; 26 planted-bug checks this milestone and last, each failed as expected. Deployed 3.7.0, Runs on Atlassian eligible. **Still not seen working in a browser** (app/README.md checks 0 to 17), so capped below 7 |
| Design | 9.5 | 5.3 (was 5.0) | 2026-11-14 | Admin page rebuilt (freeze card, alarms, break-glass, import, self-test tabs, every action with a reason); freeze and alarm banner on every panel; Demo tags. No screenshot review yet |
| Potential Impact | 9.5 | 7.3 (was 7.0) | 2026-11-14 | Answers the two objections a finance buyer raises first: "can one insider add a fake vendor?" (no: two admins and a source per record) and "what if it blocks payroll?" (break-glass by two admins that can only pay already verified accounts). Not yet shown in a README or video |
| Innovation | 9.5 | 7.8 (was 7.5) | 2026-11-14 | A tampered ledger freezes all releases by itself; property tests try random attack sequences against the invariants; the agent still counts as the person it acts for. Nothing on video yet |
| Presentation | 9.5 | 1.3 (was 1.0) | 2026-11-14 | JUDGES.md draft with the incident runbook, break-glass, key rotation and rollback. Still no root README, video or Devpost page |
| **Total** | **95%** | **57%** (was 54%) | | average of the five |

**Top gaps now, by points per hour** (one criterion point = 2 percentage points of the total):

| Rank | Gap | Raises | Points | Hours | Points per hour |
|---|---|---|---|---|---|
| 1 | Root README for judges: pitch, three screenshots, install link, five demo moments | Presentation +2.0, Impact +0.7, Design +0.2 | 5.8 | 3 | 1.93 |
| 2 | Run the 13 browser checks on the demo site and fix what breaks | Tech +1.0, Design +0.5 | 3.0 | 3 | 1.00 |
| 3 | The 3-minute video (now unblocked: core path, payment gate and agent exist) | Presentation +5.0, Impact +0.5 | 11.0 | 10 | 1.10 |
| 4 | Screenshot design review against DESIGN.md section 9, one polish pass | Design +1.0 | 2.0 | 3 | 0.67 |
| 5 | JUDGES.md plus a production install link tested on a clean site | Tech +0.5, Presentation +0.5 | 2.0 | 3 | 0.67 |

The rest of this file keeps the baseline gap tables from before week 2 for reference.

## What a 9.5 looks like, and the gaps

Gaps in each criterion are ranked by **score gain per hour** (estimated gain on this criterion divided by estimated focused hours). Some work raises several criteria; the cross-criterion ranking is at the end.

### Technological Implementation (now 5.0)

**A 9.5 for Safi:** a judge installs from the link on a fresh site, presses Load demo data, raises a real JSM request and watches it hold automatically; the callback, two approvals and release work from the panel; a payment run with a tampered line is blocked by a real workflow validator with a line-by-line reason; Safi Analyst answers in Rovo and refuses to approve; `is_safe_to_pay` answers over MCP; every step shows in a hash-chained ledger that verifies; the in-code hold catches an Automation bypass; `forge eligibility` says Runs on Atlassian. Unit tests on every gate rule, property tests on the invariants (THREAT-MODEL.md 5), and LIVE results in the README (SPEC.md 9, 11).

| Rank | Gap | Gain | Hours | Gain per hour |
|---|---|---|---|---|
| 1 | Core path clickable on the demo site: assign verifier, callback screen with record outcome, approve x2, release | +1.5 | 6 | 0.25 |
| 2 | JUDGES.md plus a production install link tested on a clean site | +0.5 | 3 | 0.17 |
| 3 | Payment-run gate wired: CSV parser with checksums, `jira:workflowValidator` on Approve and Release, B1 to B8 | +1.5 | 10 | 0.15 |
| 4 | Rovo agent with read-only actions and the actor-engine `rovo:skill` | +0.8 | 6 | 0.13 |
| 5 | THREAT-MODEL.md backlog items 1, 4, 6 (onboarding, demo loader, partial-failure reconciler) | +0.4 | 6 | 0.07 |
| 6 | `rovo:mcp` with `is_safe_to_pay` and the description pin test | +0.4 | 6 | 0.07 |
| 7 | Property-based invariant tests | +0.3 | 16 | 0.02 |

### Design (now 3.0)

**A 9.5 for Safi:** every screen meets DESIGN.md: a case panel that reads like a fintech approval card (state, payee, why held, the people chain, one primary action), a callback screen that walks the verifier through the script and refuses the planted number visibly, a registry with contact ages, a payment-run table with blocked lines first, a setup wizard and health check, and empty, loading, error and no-Rovo states everywhere. Light and dark themes via ADS tokens. Nothing looks templated.

| Rank | Gap | Gain | Hours | Gain per hour |
|---|---|---|---|---|
| 1 | Case panel rebuilt to DESIGN.md (progress tracker, people chain, why-held line, timeline with kind badges, one primary action) | +2.0 | 5 | 0.40 |
| 2 | Callback screen with the guided script and visible refusal of cooling-off contacts | +1.0 | 4 | 0.25 |
| 3 | Vendor registry screen | +0.8 | 3 | 0.27 |
| 4 | Payment-run check table | +0.8 | 4 | 0.20 |
| 5 | Empty, loading and error states on every screen | +0.5 | 2 | 0.25 |
| 6 | Setup wizard and health check (SPEC.md 10) | +1.0 | 10 | 0.10 |
| 7 | Screenshot review against DESIGN.md section 9, two polish passes | +0.5 | 4 | 0.13 |

### Potential Impact (now 6.5)

**A 9.5 for Safi:** the README and video make the case in the first 10 seconds with primary sources (IC3 2025 BEC losses, AFP 2026, FinCEN typologies), name the user (an AP lead running a JSM desk, like Atlassian's own AP service desk), and then **show** the solution stopping the exact attacks those sources describe: the planted callback number, the compromised mailbox, the change-and-revert. A pricing sketch and the "3 agents free" fit show it's buyable.

| Rank | Gap | Gain | Hours | Gain per hour |
|---|---|---|---|---|
| 1 | README impact section with the sourced numbers and the named user | +0.7 | 2 | 0.35 |
| 2 | Demo shows the three real attack patterns end to end (depends on Tech 1 and 3) | +1.5 | included in Tech | n/a |
| 3 | One-paragraph pricing and buyer section on Devpost | +0.3 | 1 | 0.30 |
| 4 | THREAT-MODEL.md "what we don't stop" stated plainly (credibility) | +0.3 | 1 | 0.30 |

### Innovation (now 7.0)

**A 9.5 for Safi:** the judge sees, not just reads, the four ideas no other entry combines: "we don't detect fraud, we make it irrelevant" (content can't lift a hold); an agent teammate that structurally has no authority, proven by a manifest test; an actor engine where "agent for X counts as X", reusable as a `rovo:skill` by any agent; and an AI-to-AI check (`is_safe_to_pay` over MCP) bound to a hash-chained ledger.

| Rank | Gap | Gain | Hours | Gain per hour |
|---|---|---|---|---|
| 1 | Show "agent for requester counts as requester" live in the panel timeline | +0.8 | 2 (after the agent ships) | 0.40 |
| 2 | Rovo agent plus `sod-actor-check` skill reusable by other agents | +0.8 | included in Tech 4 | n/a |
| 3 | `is_safe_to_pay` from an external AI client on video | +0.5 | 3 | 0.17 |
| 4 | Payment-file gate on an approval snapshot, shown blocking change-and-revert | +0.4 | included in Tech 3 | n/a |

### Presentation (now 1.0)

**A 9.5 for Safi:** a 3-minute video that shows the real product end to end (SPEC.md 12: hook, planted callback, agent-for-requester, change-and-revert climax, `is_safe_to_pay`, honest limits, recovery clock), captions, a calm brand look (DESIGN.md), a README and Devpost page that a judge can follow in under 5 minutes, and JUDGES.md with an install link that works first time.

| Rank | Gap | Gain | Hours | Gain per hour |
|---|---|---|---|---|
| 1 | README for judges: one-line pitch, three screenshots, install link, five demo moments | +2.0 | 3 | 0.67 |
| 2 | The 3-minute video (needs Tech 1 and 3 working) | +5.0 | 10 | 0.50 |
| 3 | Devpost page with title "Safi: Payment Verification", sections mirroring the rubric | +0.8 | 2 | 0.40 |
| 4 | JUDGES.md walkthrough under 5 minutes | +0.5 | 2 | 0.25 |
| 5 | Branded title card and thumbnails (DESIGN.md 3, outside Jira) | +0.2 | 2 | 0.10 |

## Cross-criterion ranking (total score gain per hour)

One point on one criterion is worth 2 percentage points of the total (each criterion is 20% of a 10-point scale).

| Rank | Work | Raises | Points | Hours | Points per hour |
|---|---|---|---|---|---|
| 1 | README for judges | Presentation +2.0, Impact +0.7, Design +0.2 | 5.8 | 3 | 1.93 |
| 2 | The video (blocked until the core path and payment gate work) | Presentation +5.0, Impact +0.5 | 11.0 | 10 | 1.10 |
| 3 | Core path clickable plus case panel to DESIGN.md | Tech +1.5, Design +2.0, Impact +0.3 | 7.6 | 11 | 0.69 |
| 4 | Callback screen and registry screen | Design +1.8, Tech +0.3 | 4.2 | 7 | 0.60 |
| 5 | Rovo agent, actions, skill | Tech +0.8, Innovation +1.6 | 4.8 | 8 | 0.60 |
| 6 | Payment-run gate and check table | Tech +1.5, Design +0.8, Innovation +0.4, Impact +0.5 | 6.4 | 14 | 0.46 |

**Lowest criterion now: Presentation (1.0).** Its biggest gain, the video, depends on the product working end to end, so the fastest route is: README skeleton now, core path and screens next, then the video.

## Update log

| Date | Milestone | Change |
|---|---|---|
| 2026-11-14 | Baseline before week 2 | First scores: 45% |
| 2026-11-14 | Week 2 milestone (core path, screens, payment gate, Safi Analyst) | Tech 5.0 to 6.5, Design 3.0 to 5.0, Impact 6.5 to 7.0, Innovation 7.0 to 7.5, Presentation 1.0. Total 54% |
| 2026-11-14 | Threat-model backlog (#1, #2, #3, #4, #5, #6 minimal, #7, #8) | Tech 6.5 to 6.8, Design 5.0 to 5.3, Impact 7.0 to 7.3, Innovation 7.5 to 7.8, Presentation 1.0 to 1.3. Total 57% |
