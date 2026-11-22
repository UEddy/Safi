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

| Criterion | Target | Ours | Independent | Used (lower) | Last update | Evidence for ours | Independent reviewer's main reasons (2026-11-22, second re-score) |
|---|---|---|---|---|---|---|---|
| Technological Implementation | 9.5 | 8.3 (was 8.4) | 8.1 (was 8.2) | 8.1 | 2026-11-22, draft 6 | Production 2.19.0, install link tested on a clean site, 498 tests with planted bugs; the video shows intake to hold, the cooling-off callback, Released by four people (now held and labelled), the blocked payment line, the MCP check ledgered and the tamper freeze. Lowered: DEVPOST still contradicts README on the production portal hold and cites a development version | Real Jira, not a mock-up; the judge-demo seeder means more than one path. Held back by: seeded demo data, the ERP swap only narrated, the admitted not-seen-live list, and docs that disagree (DEVPOST vs README; JUDGES says the video shows the validator refusal, it doesn't) |
| Design | 9.5 | 7.7 (was 7.6) | 7.6 (unchanged) | 7.6 | 2026-11-22 | Native UI Kit, status stepper, scripted callback, people, honest health check; brand cards and labelled annotations | Finished product, not a proof of concept. Held back by: dense small grey text (admin page), the panel low on the work item behind Demo mode, a Draft Studio agent, manual setup steps, and a broken judge-path table in JUDGES.md |
| Potential Impact | 9.5 | 8.2 (unchanged) | 8.0 (unchanged) | 8.0 | 2026-11-22 | Sourced problem, named audience, honest limits and comparison | Specific, costly, sourced; the design fits the attack. Held back by: no real AP team, pilot or feedback (not pursued: Eddy's decision), and adoption weight (JSM, registry import, validator, four people) |
| Innovation | 9.5 | 7.8 (was 8.2) | 7.4 (was 7.7) | 7.4 | 2026-11-22 | Agent counts as its person, ask before paying over MCP, self-freezing ledger. Lowered: shot 7's on-screen reply is a generic refusal, not "I count as the verifier", and its record still is MC-73, not AP-2 | Three genuinely new parts. Held back by: the headline idea narrated but not shown (the agent's reply at 1:22 is generic; the record at 1:28 is another case); hash-chained logs aren't new |
| Presentation | 9.5 | 7.5 (was 7.2) | 7.5 (was 7.0) | 7.5 | 2026-11-22 | Draft 6: Released held and labelled, a caption file for YouTube, -14.2 LUFS; README and JUDGES cleaned of TODOs and internal references | Tight structure, labels and callouts easy to follow, captions within about 2 s. Held back by: shot 7's voice overstating the reply, unreadable UI outside the callouts (2:08 to 2:24), the ERP step narrated, and the docs' contradictions |
| **Total** | **95%** | **79%** (39.5 of 50) | **77%** (38.6 of 50) | **77%** (38.6 of 50) | 2026-11-22 | | Total uses the lower score per criterion |

**Independent re-score (2026-11-22, second).** Same method as the first: a fresh agent with no access to this file or any earlier score, given only a sealed folder with the five rubric questions, README.md (with its screenshots), JUDGES.md, DEVPOST.md, the draft 6 video, its voiceover transcript, the YouTube caption file and the five gallery stills, told the install link is live and tested on a clean site. This time it was asked to sample at least one frame every 2 seconds and to check every caption timing against its frame. Its factual claims were checked: all hold (DEVPOST's stale "not yet seen" line and version 4.1.0, JUDGES' blank line before step 8 and overlapping step times, JUDGES' "The video shows that refusal", and shot 7's reply). Its scores are used unchanged.

**Top gaps now, by points per hour, on the lower scores** (one criterion point = 2 percentage points of the total):

| Rank | Gap | Raises (lower score) | Points | Hours | Points per hour | Who |
|---|---|---|---|---|---|---|
| 1 (done 2026-11-22, 80bdf85) | Make the written materials agree: DEVPOST's not-seen list and version line, its internal header reference; JUDGES' judge-path table (blank line, overlapping times) and the false "The video shows that refusal" | Presentation +0.3, Tech +0.2 | 0.5 | 0.5 | 1.0 | Claude drafts, Eddy approves |
| 2 (done 2026-11-22, draft 8b) | Shot 7: make voice and screen agree. Either re-record the take with a question that draws Safi's "I count as the person I act for" refusal on AP-2 and show AP-2's own Agent for person row, or reword vo-07 to what the reply says | Innovation +0.4, Presentation +0.3 | 0.7 | 1.5 | 0.47 | Eddy records (or Eddy approves a new vo-07) |
| 3 (done 2026-11-22, draft 7) | Shot 11: labelled zoomed callouts on the drill, Frozen, the demo admin's 1 of 2 and Releases allowed | Presentation +0.2, Design +0.1 | 0.3 | 1 | 0.3 | Claude |
| 4 (done 2026-11-22, draft 8: the file swap in Jira; the ERP step is still narrated) | Show the insider's swap itself in shot 9 (the file before and after) | Tech +0.2, Presentation +0.2 | 0.4 | 2 | 0.2 | Eddy records |
| 5 (done 2026-11-22, draft 8 shot 9b; live on SVT) | Show Jira's own status button refused by the workflow validator (a workflow with Approved and Released) | Tech +0.3 | 0.3 | 2 | 0.15 | Eddy sets up, Claude guides |
| 6 (parked) | MCP called from a client outside Atlassian, shown and ledgered | Innovation +0.5, Tech +0.2 | 0.7 | 4 | 0.18 | Parked (Eddy, 2026-11-22); feasibility UNVERIFIED |

**Not pursued (Eddy's decision: no outside contact):** a real AP or finance practitioner's comment on the approach (Impact +0.6).

Lowest criterion now: Innovation (7.4), then Presentation (7.5). Rank 2 raises both.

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
| 2026-11-16 | Production 2.0.0 deployed and installed on the demo site (Eddy's approval) | Not re-scored per step; scores re-estimated at the 2026-11-22 milestone |
| 2026-11-17 | Production 2.1.0 to 2.11.0: six fixes from the production check, judge item 8 (prompt injection), tamper drill, attack drills card, first-click forms, truthful agent labels; sharing turned on; Rovo Studio agent's MCP call seen live (P12) | Not re-scored per step |
| 2026-11-20 | Production 2.12.0 to 2.17.0: Try again and diagnostics; install link tested on a clean site (safi-judge-test, session 11); fresh-site fixes; migration race fix; threat-model build (F5, H3, H1, H6, G3, A5, E1, G1); writes Safi didn't confirm are checked; the user-permission prompt let through | Not re-scored per step |
| 2026-11-21 | Codegeist frame in DEVPOST, README and JUDGES; production 2.18.0 (Refresh demo dates) and 2.19.0 (recording fixes); voiceover generated and cut into 13 clips; screen recordings (UEddy/safi-clips); video drafts 1 to 3 | Not re-scored per step |
| 2026-11-22 | Video drafts 4 and 5 (record stills zoomed, opening on the numbers card, -14.2 LUFS, no subtitles, no voice credit); five gallery stills and a thumbnail; independent re-score | Ours: Tech 7.4 to 8.4, Design 6.3 to 7.6, Impact 8.1 to 8.2, Innovation 8.1 to 8.2, Presentation 4.7 to 7.2 (79%). Independent: Tech 8.2, Design 7.6, Impact 8.0, Innovation 7.7, Presentation 7.0 (77%). Total on the lower scores: 43% to 77% (38.5 of 50) |
| 2026-11-22 | Ranks 1 to 3 done (README and JUDGES cleaned, gallery Released still, draft 6 with the Released hold, caption file, -14.2 LUFS); second independent re-score | Ours: Tech 8.4 to 8.3, Design 7.6 to 7.7, Innovation 8.2 to 7.8, Presentation 7.2 to 7.5, Impact unchanged (79%). Independent: Tech 8.1, Design 7.6, Impact 8.0, Innovation 7.4, Presentation 7.5 (77%). Total on the lower scores: 38.5 to 38.6 of 50 (77%) |
| 2026-11-22 | Gap 1: DEVPOST and JUDGES agree (production 2.19.0, AP-2 portal hold under seen, judge path 0:00 to 4:55 with no overlap, the unshown validator claim removed). Gap 3: draft 7, shot 11 cropped about 1.25x with six labelled callouts | Not re-scored (Eddy decides when) |
| 2026-11-22 | Gaps 2, 4 and 5 done: P23 retakes (session 15), draft 8b (shot 7 on AP-2 with Safi's role check and the Refused record, new vo-07; shot 9 file swap; shot 9b validator refusal, vo-09b; 2:53, -14.1 LUFS); production 2.20.0 (Refused lozenge) and 2.21.0 (about 5 to 6 minutes); docs made consistent | Not re-scored. Our estimate on the lower scores: about 40.3 of 50 (Tech ~8.6, Design ~7.7, Impact 8.0, Innovation ~7.8, Presentation ~8.2), unverified until the third independent re-score |
