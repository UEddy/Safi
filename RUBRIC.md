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

| Criterion | Target | Ours | Independent | Used (lower) | Last update | Evidence for ours | Independent reviewer's main reasons |
|---|---|---|---|---|---|---|---|
| Technological Implementation | 9.5 | 7.4 (was 7.2) | 4.5 | 4.5 | 2026-11-15, recheck and 4.9.0 | Self-test 11 of 11 on the live site (TiDB duplicate keys recognised by errno 1062); migrations by name. The hourly ledger check once verified 0 entries on an 82-entry ledger: it now fails, visibly, whenever it verifies fewer entries than an independent count (the next live run read 83). Every agent action is ledgered as the agent for the person. 330 tests; plants P119 to P128 caught. Studio's duplicate tool listing is still open | No install link, so nothing can be tested; freeze, intake, MCP and two-admin paths not seen live; B09 duplicate tools |
| Design | 9.5 | 6.3 (was 6.1) | 3.0 | 3.0 | 2026-11-15 | Screens seen in a real browser. Fixed: cut-off lozenges (short label, full text beside), two Activity headings, mixed demo tags, contradictory Health copy, duplicate demo masks. Still: the panel must be opened by hand (no Forge option), no screenshot review against DESIGN.md yet | No screenshots, video or install: no UI a judge can see; panel opened by hand |
| Potential Impact | 9.5 | 8.1 (was 8.0) | 6.0 | 6.0 | 2026-11-15 | The judge path's attack moments (planted number, agent for the requester, change and revert, ask before paying) were shown stopping on a live site | Sourced problem and audience, but JSM intake never shown; no practitioner validation |
| Innovation | 9.5 | 8.1 (was 7.9) | 6.0 | 6.0 | 2026-11-14 | is-safe-to-pay over MCP for other AI agents, ledgered; health that admits what it can't see. Not yet shown from an external client | Callback and dual control are established practice; the novel parts (agent counts as its person, AI-to-AI check, self-freezing ledger) barely shown; no comparison to existing tools |
| Presentation | 9.5 | 4.7 (was 4.5) | 2.0 | 2.0 | 2026-11-15 | JUDGES.md now covers the real first-run obstacles (panel opening, the work-type screen, the slow Rovo pane); judge checklist and item descriptions say how to open the panel. Still no video, screenshots, install link or live Devpost page | No video, Devpost page or install link; README clear and honest; documents disagreed (now fixed) |
| **Total** | **95%** | **69%** (34.6 of 50) | **43%** (21.5 of 50) | **43%** (21.5 of 50) | 2026-11-15 | | Total uses the lower score per criterion |

**Independent re-score (2026-11-15).** A fresh reviewer with no access to this file or our scores read only the rubric questions, README.md, JUDGES.md, DEVPOST.md, VIDEO.md and the browser results, knowing that no video, install link or Devpost page exists, and scored as a strict judge with 5 minutes. From now on the total uses the lower of the two scores per criterion.

**Top gaps now, by points per hour, on the lower scores** (one criterion point = 2 percentage points of the total):

| Rank | Gap | Raises (lower score) | Points | Hours | Points per hour | Who |
|---|---|---|---|---|---|---|
| 1 | The nine screenshots in PC-SESSION.md part 2, into the README | Design +1.5, Presentation +0.5, Tech +0.3 | 2.3 | 1 | 2.3 | Eddy on the PC (Claude in Chrome) |
| 2 | Production deploy and an install link tested on a clean site | Tech +2.0, Presentation +1.0, Design +0.5 | 3.5 | 3 | 1.17 | Eddy approves; Claude deploys |
| 3 | Live Devpost page from DEVPOST.md, with real links | Presentation +1.0 | 1.0 | 1 | 1.0 | Eddy |
| 4 | The 3-minute video (VIDEO.md, with the script fixes in the 2026-11-15 report) | Presentation +4.0, Design +1.0, Impact +0.5 | 5.5 | 8 | 0.69 | Eddy records |
| 5 | Run the rest of the browser checks with a second admin and a JSM project (intake held live, freeze path, Part D) | Tech +1.0, Impact +1.0 | 2.0 | 3 | 0.67 | Eddy, with a second account |

Biggest single loss: Presentation without a video (the reviewer put it at about 5 points). Rank 4 is the largest total gain; ranks 1 to 3 come first because they are faster and the video needs the install link and screenshots' setup anyway.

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
| 2026-11-14 | Decisions 2 to 6, root README, judge mode design | Tech 6.8 to 6.9, Design 5.3 to 5.4, Impact 7.3 to 7.7, Innovation 7.8 to 7.9, Presentation 1.3 to 2.8. Total 61% |
| 2026-11-14 | Judge mode (seeding, setup, banner), VIDEO.md | Design 5.4 to 5.8, Impact 7.7 to 7.8, Presentation 2.8 to 4.0; Tech and Innovation unchanged. Total 65% |
| 2026-11-14 | MCP tools, recovery clock, health check, DEVPOST.md | Design 5.8 to 6.0, Impact 7.8 to 7.9, Innovation 7.9 to 8.1, Presentation 4.0 to 4.5; Tech held at 6.9 until browser checks. Total 67% |
| 2026-11-14 | Recovery-clock roles, independent review, R1 and R2 fixed | No score change: Tech held at 6.9 until browser checks; the fixes remove two reachable flaws a judge or reviewer could find. Total 67% |
| 2026-11-15 | Review fixes R3 to R8, R10, R12; group settings | Design 6.0 to 6.1, Impact 7.9 to 8.0; Tech held at 6.9 until browser checks. Total 67% (33.6 of 50) |
| 2026-11-15 | First browser session and its fixes (4.7.0) | Tech 6.9 to 7.2, Design 6.1 to 6.3, Impact 8.0 to 8.1, Presentation 4.5 to 4.7; Innovation unchanged. Total 69% |
| 2026-11-15 | Recheck, hourly-check guard, Eddy's decisions (4.9.0) | Tech 7.2 to 7.4; others unchanged. Total 69% (34.6 of 50) |
| 2026-11-15 | README for judges, PC-SESSION.md, independent re-score | Ours unchanged at 69%. Independent: Tech 4.5, Design 3.0, Impact 6.0, Innovation 6.0, Presentation 2.0 (43%). Total now uses the lower score: 43% |
| 2026-11-15 | Merged to main; VIDEO.md one case end to end (2:43) and NARRATION.md; JSM-SETUP.md; DEPLOY.md; competitor comparison with sources | No score change: nothing new is visible to a judge yet. The comparison answers the reviewer's top Innovation loss (no comparison with existing tools, about 2 points); credit only on the next independent re-score |
