# Codegeist 2026: idea research and ranked shortlist

Research date: 2026-11-14. Research only, no app code.

How this was researched: GitHub search (via `gh api search/repositories`, 134 public repos mentioning Codegeist 2026) and web search. From this workspace, WebFetch could not resolve devpost.com, developer.atlassian.com, community.developer.atlassian.com or www.atlassian.com, so every Atlassian fact below comes from search-engine snippets of those pages, not from reading the page myself. Facts marked VERIFY-PAGE should be opened in a browser before you rely on them. Anything marked UNVERIFIED has no primary source.

---

## 1. Corrections and additions to the brief

| # | Brief said | What I found | Source |
|---|---|---|---|
| C1 | rovo:skill is EAP; open question whether it blocks an install-link submission | **It very likely does.** The rovo:skill reference says apps that declare `rovo:skill` "can only be deployed to development environments". The shareable installation link in the developer console needs a production deployment (`forge deploy -e production`). An app with `rovo:skill` in its manifest therefore cannot produce a judge install link. This is an inference from two sources, so VERIFY-PAGE. Workaround: keep the skill as a plain `SKILL.md` in the repo for third-party agents, which Tickmark and Covenant already do, and use `action` modules (GA) for the "reusable rovo:action" part of the Best Agents bonus. | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/ ; https://developer.atlassian.com/platform/forge/distribute-your-apps/ ; https://community.developer.atlassian.com/t/problem-in-do-installation-link-for-production-in-my-forge-app/98889 |
| C2 | Best Marketplace bonus = published app | Being **submitted for listing** is enough: entrants give either the listing link or the Marketplace review ticket link. | https://codegeist2026.devpost.com/rules (search snippet, VERIFY-PAGE) |
| C3 | Find out who pays for rovo:agent reasoning | **The customer.** The Forge pricing page says Rovo credits are drawn from the customer organization's pooled Rovo allowance, whatever built the agent (Atlassian, Studio, or a Marketplace Forge app). The developer pays only for the Forge compute, storage and logs of the actions the agent invokes. Rovo overage billing starts **Dec 3, 2026**, inside the build window, so a judge site with a small allowance could hit a cap (UNVERIFIED for demo sites). | https://developer.atlassian.com/platform/forge/forge-platform-pricing/ ; https://support.atlassian.com/rovo/docs/rovo-usage-limits/ ; https://viter.io/blog/rovo-credits |
| C4 | Forge LLMs: no free quota, Haiku 4.5 $1 in / $5 out | Confirmed. Also Sonnet 4.5 $3 / $15 and Opus 4.6 $5 / $25 per 1M tokens, billed as Forge credits **to the app developer**. Billing started June 1, 2026 per the Preview announcement. So on judges' sites, **Forge LLM calls are billed to you, and Rovo agent reasoning is billed to the judge's site.** Design consequence: put the AI reasoning in `rovo:agent`, keep app-side code deterministic, and make Forge LLM optional. | https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/ ; https://community.developer.atlassian.com/t/now-in-preview-build-ai-powered-forge-apps-with-atlassian-hosted-llms/101045 |
| C5 | Teamwork Graph API: Preview, read-only, asUser only | Mostly confirmed, but the docs disagree with each other: the scopes page says Preview, while the bridge page and API overview still say EAP. Scopes are now granular, `read:graph:<object>:<product>` (for example `read:graph:issue:jira`), and the old product-wide `read:graph:jira` / `read:graph:confluence` are being retired. A query that crosses an object type you lack scope for **silently drops** those items. Results are filtered by the user's permissions. `requestTeamworkGraph` is typed only on `asUser()` in @forge/api 8.3.0. A raw `asApp` call to `/graphql/twg` seems to work but is undocumented. A community write-up says no allowlisting was needed in October 2026, which partly answers the thread 103827 question (UNVERIFIED for judge sites). | https://developer.atlassian.com/platform/teamwork-graph/scopes/ ; https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/requestTeamworkGraph/ ; https://community.developer.atlassian.com/t/teamwork-graph-calling-the-api-asapp/103402 ; https://community.developer.atlassian.com/t/reading-the-teamwork-graph-api-from-a-forge-rovo-agent-the-failures-that-return-http-200-or-an-empty-list/103629 |
| C6 | rovo:mcp is Preview | Confirmed Preview. At most one `rovo:mcp` module per app. Its tools are available to Rovo Studio custom agents. External MCP clients are **off by default**; an org or site admin turns them on per installation, and the endpoint is `https://mcp.atlassian.com/forge/<appId>`. Covenant (a 2026 entry) says its MCP endpoint works from an install-link install, which is evidence that rovo:mcp deploys to production (UNVERIFIED, a repo claim). | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/ ; https://community.developer.atlassian.com/t/rfc-134-forge-rovo-tools-and-mcp/100683 ; https://github.com/Dheeru-Reddy-ui/covenant |
| C7 | Demo site commands | Confirmed: `forge site provision`, then `forge deploy`, then `forge install --demo-site` (or `-D`). Active for 90 days, one active demo site per developer, cannot be combined with `--site`. Includes enterprise editions of Jira, Confluence, JSM and Rovo. | https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/ ; https://developer.atlassian.com/platform/forge/cli-reference/site-provision/ ; https://community.developer.atlassian.com/t/rovo-chat-agents-not-available-on-free-developer-site-for-codegeist-2026/103526 |
| C8 | "Agents assignable to Jira work items" | Jira lets you assign work items to Rovo agents and third-party agents from the assignee field (announced April 27, 2026). An agent needs its **Work item surface** turned on in Studio, which the Rovo docs call beta. A Forge remote agent receives `invocationType: ISSUE_ASSIGNMENT` with the work item id, key, summary and description. Whether a plain Forge `rovo:agent` shows in the assignee picker on a judge's site is **UNVERIFIED**. Plan an issue-panel button as the fallback. | https://jira.launchnotes.io/announcements/put-ai-teammates-to-work-right-inside-jira ; https://support.atlassian.com/rovo/docs/collaborate-with-your-rovo-agent-on-work-items/ ; https://developer.atlassian.com/platform/forge/remote-agents-in-jira/ |
| C9 | Prize structure | Consistent with the $120K total: 3 categories x ($15k + $8k + $5k) = $84k, plus 24 bonuses x $1.5k = $36k. Each category has exactly 3 podium slots. | https://luma.com/6t1ji0in ; https://codegeist2026.devpost.com/rules (snippet) |
| C10 | Deadline Dec 22, 12:00 PM PT = 21:00 Lagos | Correct. PST is UTC-8 in December and WAT is UTC+1, so 20:00 UTC. A third-party tracker gives the same instant as "Dec 23, 01:30 IST". | https://github.com/JannetEkka/DSProjects/issues/86 |
| C11 | 2025 winners (Secure Notes, Frank., FleetOps; 5 of 9 also won Best Rovo) | **Not re-verified.** The atlassian.com blog was unreachable from here; the search results only confirm the page exists. 2025 bonuses were $2k each (Runs on Atlassian, Best Rovo, Forge agents/actions), so "Best Rovo" then maps roughly to "Best Agents" now. | https://www.atlassian.com/blog/developer/meet-the-winners-of-codegeist-2025-atlassian-williams-racing-edition ; https://www.atlassian.com/blog/developer/codegeist-2025-kickoff |
| C12 | No Marketplace equivalent for Clearside Guard found | Still no **Marketplace** equivalent found, but there is now a **2026 entry in the same lane**: `gifate/payment-guard`, "a Forge app for JSM that stops duplicate invoice payments and holds vendor bank-account changes until they are verified". It was created 2026-11-14 and is a README-only stub today. Related: `Mattbusel/counterparty-for-jira` (third-party due diligence). | https://github.com/gifate/payment-guard ; https://github.com/Mattbusel/counterparty-for-jira |
| C13 | Runs on Atlassian | The badge is applied automatically, with no application. Apps using customer-managed egress or remotes are not eligible. `forge eligibility` checks it. It is no longer a bonus this year, but it is a good security story. | https://developer.atlassian.com/platform/forge/runs-on-atlassian/ ; https://developer.atlassian.com/platform/forge/customer-managed-egress-and-remotes/ |

The judge signals (Danny Thompson on deterministic gates, Sherif Mansour on attribution) stay UNVERIFIED. I found nothing new on them.

---

## 2. Platform feasibility

"Install link" means the app is deployed to production and installed by a judge from the console Distribution link.

| Module / API | Status | Works via install link on judge sites | Cost and who pays | Source |
|---|---|---|---|---|
| `jira:issuePanel`, `jira:projectPage`, `jira:adminPage`, `jiraServiceManagement:*` UI modules (UI Kit) | GA | Yes | Forge compute, developer, within the free allowance | https://developer.atlassian.com/platform/forge/forge-platform-pricing/ |
| `jira:workflowValidator` / `jira:workflowCondition` (the hard gate) | GA | Yes (UNVERIFIED for JSM team-managed projects) | Forge compute, developer | https://developer.atlassian.com/platform/forge/manifest-reference/modules/ (index, VERIFY-PAGE) |
| `trigger` (Jira events), `scheduledTrigger` | GA | Yes | Forge compute, developer | same |
| Forge SQL / KVS storage | GA (SQL Preview editions may skew `forge eligibility`) | Yes | Storage, developer | https://developer.atlassian.com/platform/forge/runs-on-atlassian/ |
| `rovo:agent` | GA | Yes, on sites with Rovo; Adam Moore says judge sites have it (thread 103823, not re-read here) | **Rovo credits: customer (judge site)**; action compute: developer | https://developer.atlassian.com/platform/forge/forge-platform-pricing/ |
| `action` (Rovo actions) | GA | Yes | Forge compute, developer | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/ |
| `rovo:agentConnector` / remote agents | Available (status not confirmed) | Unknown; needs a remote, which breaks Runs on Atlassian | Your own hosting plus Rovo credits | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent-connector/ |
| `rovo:skill` | **EAP, development environments only** | **No** (see C1) | n/a | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/ |
| `rovo:mcp` | Preview | Likely yes (Covenant claim); external clients need admin opt-in | Forge compute, developer; the calling agent's model is on the client | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/ |
| Teamwork Graph API read (`requestTeamworkGraph`, asUser) | Preview (docs also say EAP) | Unknown; allowlisting apparently not needed (community, Oct 2026) | Free API, developer compute | https://developer.atlassian.com/platform/teamwork-graph/scopes/ |
| Teamwork Graph connector (write) | Unknown status | Unknown | Developer compute | https://community.developer.atlassian.com/t/external-ai-access-and-teamwork-graph-integration-for-forge-apps/102929 |
| Forge LLMs | Preview | Likely yes (Covenant's README uses it in production with `claude-haiku-4-5-20251001`, UNVERIFIED) | **Developer, no free quota**, Haiku 4.5 $1/$5 per 1M tokens | https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/ |
| Agent assignee on a work item | Jira feature GA; Studio "Work item surface" beta | Unknown for Forge agents | Rovo credits, customer | https://support.atlassian.com/rovo/docs/collaborate-with-your-rovo-agent-on-work-items/ |
| Install link from a dev environment | n/a | **No**, production only | n/a | https://developer.atlassian.com/platform/forge/distribute-your-apps/ |

Design rule from this table: core loop = UI Kit + workflow validator + storage + `rovo:agent` + `action` (+ `rovo:mcp`). Forge LLM is used only where the agent cannot do the job, and capped. No `rovo:skill` in the production manifest. No egress.

---

## 3. Category crowding map (2026 public repos)

Source: 134 GitHub repos found via `search/repositories` for "codegeist 2026" on 2026-11-14. I grouped them by their descriptions; the categories are my guess, not what the authors declared. Devpost submissions are hidden until the deadline, so this only covers people who build in public.

| Lane | Count (approx.) | Entries | Crowding |
|---|---|---|---|
| Software: decision memory / decision drift | ~20 | Precedent (7 different repos: Wayo2003, demonjd2026-afk, lutimize, mvirgiawancr, qybaihe, vanichitkara, zouhirmahjoubi), Accord, ANTICIPATE, Decision Recall, Decision Memory, Decision Keeper, Decided, decision-catch, decision-drift-guard, KATIE/ERIE, Premise, Loadbearing, DecisionGuard, DecisionLog, Empty Chair, Decision Drift Sentinel | Saturated |
| Software: release readiness / merge gates | ~14 | ShipCheck, Ship Check, ShipScope, ShipSignal, ShipSure, Release Gate, Rayon d'impact, Blast Radius, Tripwire, ChronosMCP, Merge Policy Gate, Merge Gate Explainer, Merge avec contexte, ReadyGate, SpecGuard, Preuve a l'appui, Context Pack | Saturated |
| Software: incidents / postmortems | ~11 | Change Suspects, Incident Time Machine, Incident Context Copilot, Hindsight, Scar Tissue, Postmortem Pilot, ForgeGraph Sentinel, Deja-vu CI, Upstream Status, Problemes caches, Triage Lens, Retrace | Saturated |
| Software: AI agent governance / safety | ~10 | Warden, agent-change-gate, ticket-conductor-safety, Permis, MCP Sentinel, Banc, Chantiers en collision, Delegable ou pas, RepoGuard, Package Reality Check, SecretSentry, Placard du wiki, Tickets pieges | Crowded |
| Software/Business: handovers and context | ~9 | Relay (x2), Handover, Handoff Brief, HandoffIQ, Understudy, Porchlight, ContextShip, ContextForge, ContextFlow, MeetBrief, Standup Compass, Unjam, Cold Read, DriftCheck | Crowded |
| Software: regulated traceability | ~7 | TraceGuard, Trace, Tracewell (x2), Change Radius, Heliotrope, Redline, Interlock, Config Doctor | Crowded |
| **Business: finance, controls, contracts** | ~14 | **Payment Guard** (vendor bank changes + duplicate invoices), Claim Buddy (expenses), Close Context (month-end close), Tickmark (SOX evidence), Covenant (contract obligations), Notice Window (contract notice days), ScopeGuard (SOW scope creep), ControlProof (ISO/SOC2/NDPA), Counterparty (due diligence), ClauseClock (SLA credits), Reconcile (spreadsheet compare), Promise Keeper, Promise Ledger, RippleGuard, Tether, L'addition | **Filling fast; finance is the hot sub-lane** |
| Business: people / team | ~4 | Team Ladder, Fair Hygiene, Sprint Autopsy, Vigie | Moderate |
| Specialized: health, labs, quality | ~7 | Lab QC (Westgard), Docarion clinical triage, imaging incident triage, Recurrence Radar (CAPA), Benchcheck, Heliotrope, Golden Set | Moderate |
| Specialized: legal / regulatory clocks | ~4 | Plazos (court deadlines), 72 Hours (breach notification), DORA Incident Desk, InfoPath Afterlife | Moderate |
| Specialized: logistics, fleet, facilities | ~5 | Haulboard, LogiMind, Shipment Schedule Change Review, Precedent for buildings, Gammes (runbooks) | Moderate |
| Specialized: lending, cold chain, payments disputes | **0 found** | none | **Open** |

Takeaways: Software Teams is the worst place to be. Business finance is attractive but now has 14 public entries, one of them in Clearside's exact lane. Specialized Industries has the most open sub-lanes, and the 2025 Specialized winner (FleetOps) was a concrete operational workflow (C11).

Repo sources: https://github.com/gifate/payment-guard , https://github.com/Apihpih96/claim-buddy , https://github.com/Cubiczan/close-context , https://github.com/HyunsikParker/tickmark , https://github.com/Dheeru-Reddy-ui/covenant , https://github.com/G-ojies/lab-qc , https://github.com/Sarcastic-Soul/recurrence-radar , https://github.com/yuan05-afk/72hours , https://github.com/CVasilopoulos/dora-incident-desk , https://github.com/LeziaR/haulboard . Full list: `gh api -X GET search/repositories -f q='codegeist 2026'`.

---

## 4. Ideas

Scoring scale: 1 to 5 per judging criterion (each 20%). "Gate" = deterministic verification gate theme; "Attribution" = who (agent or human) changed what, with history.

LLM cost assumptions for every idea: Rovo agent reasoning is billed to the judge's site (C3). The Forge LLM figures are worst case if you add app-side calls with Haiku 4.5 at roughly 3k input + 0.5k output tokens per call = about $0.0055 per call. 50 judge installs x 20 calls = 1,000 calls = about **$5.50**. These are my estimates, not measured.

### Idea 1. Clearside Guard: payment-detail change control (your idea, expanded)

- **Target user:** AP / vendor-master specialist at a 50 to 1,000 person company that runs finance requests in JSM. Second user: the controller who approves.
- **Category:** Business Teams. **Primary bonus:** Best Agents (rovo:agent + reusable actions). Fallback bonus: Best Marketplace (only needs a review ticket, C2).
- **The job, end to end:** request arrives (vendor bank change, new vendor, or **employee payroll account change**, the same fraud pattern) -> vendor goes on payment hold -> callback to the number **already on file** -> verifier records the result with evidence -> second human approves -> hold lifts -> 30-day watch on the first payment to the new account -> audit export.
- **Why it matters:** BEC losses were $2.77B in 2024 (21,442 complaints) per FBI IC3 as reported by secondary sources, and the standard advice is callback verification on a known number. https://www.nacha.org/news/fbis-ic3-finds-almost-85-billion-lost-business-email-compromise-last-three-years ; https://abnormal.ai/blog/2024-fbi-ic3-report (primary IC3 PDF not opened, VERIFY-PAGE). The callback is an existing habit, so this is not a new behavior.
- **Core-loop modules:** JSM request type + `jira:issuePanel` / JSM agent view panel; `jira:workflowValidator` that blocks "Approved for payment" while a hold exists (the hard gate); Forge SQL for the vendor-master snapshot and an append-only audit log; `rovo:agent` "Clearside Analyst" with actions `get-change-request`, `compare-to-vendor-on-file`, `draft-verification-packet`, `list-holds`. **No approve action exists**, so the agent cannot approve even if prompted. Optional `rovo:mcp` exposing the read actions. Optional TWG read (asUser) to show who else touched the vendor recently.
- **Deterministic checks (no AI):** IBAN mod-97 and NUBAN check digit; does the request's sender domain match the domain on file (edit distance, look-alike characters); callback number = on-file number (never one from the request); separation of duties requester != verifier != approver, enforced by accountId in the validator; cooling-off timer.
- **No-Rovo fallback:** the panel runs the same deterministic checks and renders the packet from a template. Only the free-text risk narrative is missing.
- **LLM cost:** $0 developer side if all AI is in rovo:agent. Optional Forge LLM extraction from PDF letters: about $5.50 for judging.
- **Closest competitors:** Marketplace: none found for bank-change verification (search above); native JSM approvals and generic approval apps cover dual approval but not callback-to-file or holds. Outside Atlassian: Eftsure and Trustpair (https://www.eftsure.com/blog/industry-news/$2.7b-lost-to-email-fraud-fbi-urges-cfos-to-secure-ap/). 2026: **Payment Guard** (same lane, stub today), Counterparty (due diligence, different job), Claim Buddy (expenses).
- **Why you over Payment Guard:** callback-to-file evidence capture, enforced SoD in a workflow validator, agent cannot approve by construction, payroll diversion covered, and a published eval. If Payment Guard ships a strong product, this lane splits judges' attention. That is the main risk.
- **Gate fit 5/5, Attribution fit 5/5:** each hold, callback and approval is an audit row with actor accountId, actor type (human / Rovo action / trigger) and an evidence hash, mirrored as a Jira comment.

| Criterion | Score | Reason |
|---|---|---|
| Technological Implementation | 4 | Validator gate + SQL audit + agent actions is solid; nothing exotic |
| Design (complete product) | 5 | One job, full lifecycle, buildable in 5 weeks |
| Potential Impact | 5 | Direct money loss prevented, every company with AP |
| Innovation | 3 | The control is old; doing it inside JSM with an agent that cannot approve is the new part. Payment Guard lowers the score |
| Presentation | 5 | A fraud attempt being stopped on screen makes an easy story |

### Idea 2. Excursion Desk: cold-chain temperature excursions (new)

- **Target user:** QA officer at a pharma or vaccine distributor (GDP-regulated), receiving temperature logger alarms.
- **Category:** Specialized Industries. **Primary bonus:** Best Agents.
- **The job:** excursion reported in JSM with the logger CSV attached -> lot quarantined -> deterministic calculation of time out of range against the product's **stability budget** from a Confluence table -> agent drafts the deviation report and recommended disposition -> Qualified Person signs disposition (release / reject / test) -> lot unquarantined only after signature -> CAPA work item when the same lane or carrier repeats.
- **Why it matters:** EU GDP and WHO TRS 961 Annex 9 require deviation logging, risk assessment, investigation and CAPA (as summarized by https://eupry.com/solutions/temperature-excursions/ , VERIFY-PAGE against primary texts). Vaccine cold chain is relevant locally (UNVERIFIED, no source gathered).
- **Core-loop modules:** JSM request + issue panel, attachment read (CSV), Confluence page read (stability table), workflow validator (no release without QP signature), Forge SQL audit, rovo:agent + actions, scheduled trigger for repeat detection.
- **No-Rovo fallback:** deterministic budget math and a templated report.
- **LLM cost:** $0 with rovo:agent; the CSV math is code.
- **Competitors:** Marketplace: Quality Events for Jira (CAPA, deviations, GMP) https://marketplace.atlassian.com/apps/3669831043/quality-events-for-jira , Clearlane CAPA (medical devices) https://marketplace.atlassian.com/vendors/96270503/clearlane-apps . Neither does excursion budgets. 2026: Lab QC, Recurrence Radar (CAPA), Benchcheck. None found in cold chain.
- **Gate 5, Attribution 5.** The quarantine is a hard gate and the QP signature is recorded with its actor.

| Criterion | Score | Reason |
|---|---|---|
| Technological Implementation | 4 | CSV parsing + Confluence table + validator |
| Design | 4 | Full lifecycle, but you must learn GDP vocabulary well enough to look credible |
| Potential Impact | 4 | Real compliance and product-loss cost; a narrower audience than AP |
| Innovation | 5 | Open lane in both Marketplace and 2026 entries |
| Presentation | 4 | A temperature chart crossing a line looks good; harder to explain in 5 minutes |

Weak point: proving that distributors run quality events in Jira. Quality Events for Jira and Clearlane CAPA existing on the Marketplace is partial evidence of demand.

### Idea 3. Onya for lenders: covenant monitoring (your idea)

- **Target user:** portfolio manager or credit analyst at a private-credit fund or bank.
- **Category:** Specialized Industries. **Primary bonus:** Best Agents.
- **Job:** credit agreement in Confluence -> each covenant becomes a Jira item with a formula -> quarterly financials attached -> deterministic headroom calculation -> breach opens a waiver / cure-period workflow -> compliance certificate ticket can be assigned to the agent to draft.
- **Modules:** Confluence read, Jira items, attachment parse (xlsx/CSV), validator, rovo:agent; agent assignee if C8 works.
- **No-Rovo fallback:** calculation and templates work; only drafting is missing.
- **LLM cost:** extracting covenant definitions from a credit agreement is long-context. With Forge LLM, roughly 30k tokens in per agreement = about $0.03 to $0.05 each; still small. Or let the user enter definitions in a form ($0).
- **Competitors:** Marketplace: none found for financial covenants (search: https://marketplace.atlassian.com/apps/1236504/appvibe-contract-management is generic contract management). 2026: Covenant (contract obligations, legal dates, not financial ratios), Notice Window. Outside Atlassian: loan servicing platforms (not researched).
- **Gate 4, Attribution 4.**

| Criterion | Score | Reason |
|---|---|---|
| Technological Implementation | 4 | Formula engine + extraction |
| Design | 3 | The covenant-definition step is hard to make clean |
| Potential Impact | 3 | Lenders rarely work in Jira (your noted weak point; no evidence found either way) |
| Innovation | 4 | Open lane |
| Presentation | 3 | Ratios need explaining to a general judge |

### Idea 4. Chargeback Desk: card dispute deadlines for fintech support (new)

- **Target user:** disputes analyst at a fintech or merchant whose support runs in JSM.
- **Category:** Business Teams or Specialized. **Bonus:** Best Agents.
- **Job:** dispute ticket -> reason code sets a deterministic response deadline and an evidence checklist -> agent assembles the representment pack from linked tickets and attachments -> submission blocked until the checklist is complete -> outcome logged; loss rate per reason code.
- **Modules:** JSM, issue panel, validator, SLA-like clock (scheduled trigger), SQL, rovo:agent.
- **No-Rovo fallback:** checklist and clocks work without AI.
- **LLM cost:** $0 with rovo:agent.
- **Competitors:** none found in 2026 repos ("chargeback", "dispute" searches empty). Same shape as 72 Hours and Plazos (deadline clocks). Card-scheme rule tables are partly proprietary (UNVERIFIED), which is a content risk.
- **Gate 4, Attribution 4.**

| Criterion | Score | Reason |
|---|---|---|
| Technological Implementation | 3 | Mostly clocks and checklists |
| Design | 4 | Clear lifecycle |
| Potential Impact | 4 | Direct revenue recovery |
| Innovation | 3 | Deadline-clock pattern already used by others |
| Presentation | 3 | Domain jargon |

### Idea 5. Authority Matrix: delegation-of-authority gate for JSM requests (new)

- **Target user:** finance ops / procurement admin who routes spend, refunds and credit notes.
- **Category:** Business Teams. **Bonus:** Best Agents or Marketplace.
- **Job:** the DoA matrix lives as a Confluence table -> each request is checked in code against amount, category and requester -> routed to an approver who actually has the authority -> blocked if self-approval or split purchases are detected.
- **Competitors:** native JSM approvals; Claim Buddy (expenses vs policy); generic approval apps (not searched in depth, UNVERIFIED).
- **Gate 5, Attribution 4.** **LLM cost:** $0.

| Criterion | Score | Reason |
|---|---|---|
| Technological Implementation | 3 | Rule engine |
| Design | 4 | Simple, complete |
| Potential Impact | 4 | Broad |
| Innovation | 2 | Close to native approvals and Claim Buddy |
| Presentation | 3 | A less dramatic story |

### Idea 6. Nivaria battlecards in Confluence (your idea, parked)

- **Target user:** product marketing manager. **Category:** Business. **Bonus:** Best Agents.
- **Needs web egress** for competitor sources, which breaks Runs on Atlassian and your "no egress" rule. **LLM cost:** high (summarizing web pages). **Competitors:** many sales-enablement tools outside Atlassian (not researched).
- **Gate 2, Attribution 3.**

| Criterion | Score | Reason |
|---|---|---|
| Technological Implementation | 3 | Egress + summarization |
| Design | 3 | |
| Potential Impact | 3 | |
| Innovation | 2 | Generic AI content |
| Presentation | 3 | |

### Score summary

| Idea | Tech | Design | Impact | Innovation | Presentation | Total /25 | Gate | Attribution |
|---|---|---|---|---|---|---|---|---|
| 1 Clearside Guard | 4 | 5 | 5 | 3 | 5 | **22** | 5 | 5 |
| 2 Excursion Desk | 4 | 4 | 4 | 5 | 4 | **21** | 5 | 5 |
| 3 Onya | 4 | 3 | 3 | 4 | 3 | 17 | 4 | 4 |
| 4 Chargeback Desk | 3 | 4 | 4 | 3 | 3 | 17 | 4 | 4 |
| 5 Authority Matrix | 3 | 4 | 4 | 2 | 3 | 16 | 5 | 4 |
| 6 Nivaria | 3 | 3 | 3 | 2 | 3 | 14 | 2 | 3 |

---

## 5. Ranked top 3

### Odds argument

Each category has 3 podium slots; Best Agents has 6. 3,132 registrants is the number you gave; most will not submit (no data on the submission rate).

1. **Clearside Guard.** It has the best Impact + Presentation pair, the theme fit is literal ("ship with confidence" = do not pay a fraudster), and it scores 5/5 on both judge signals. Business Teams is filling with finance entries, but most of them are review or summarization tools (Claim Buddy, Close Context, Tickmark). Clearside is the only one built around a **blocking control**. Payment Guard is the real threat, so win on execution: an eval table, the SoD validator, payroll diversion, and a polished video. The odds of a Best Agents bonus are also good, because the agent has a sharp, safe role (drafts and checks, cannot approve).
2. **Excursion Desk.** It has the highest Innovation and an empty lane, and Specialized is the least crowded category. It loses to #1 only on domain credibility for a solo builder and on how quickly a judge understands it. Choose it instead of #1 if Payment Guard turns into a strong public build before about Nov 24.
3. **Onya.** An open lane, but the Impact and Design scores are weak until you can show that lenders use Jira.

### Clearside Guard: full-lifecycle feature list

1. **Intake:** JSM request types "Change supplier bank details", "New supplier", "Change my payroll account". Portal form fields + attachment (bank letter).
2. **Snapshot of record:** on install, an admin page to import the vendor master as CSV (vendor id, legal name, on-file contact name, phone, email domain, current account hash). The request is never trusted for contact data.
3. **Automatic hold:** a `trigger` on issue created puts the vendor in HOLD; payment-release items for that vendor fail the `jira:workflowValidator` with the reason shown.
4. **Deterministic checks panel:** IBAN / NUBAN validity, sender domain vs on-file domain (look-alike flag), account changed in the last N days, request made on a Friday afternoon or with urgency (flag only), requester identity.
5. **Callback task:** a subtask assigned to a verifier who is not the requester. It shows **only the on-file number**. The verifier records date, time, person reached, outcome and an optional recording reference. The app hashes the evidence.
6. **Agent (Clearside Analyst):** assignable to the request, or invoked from the panel. It reads the request and the snapshot through actions, writes a verification packet as a comment marked "Drafted by agent", and lists discrepancies. It has no write action that changes hold state.
7. **Dual approval:** two distinct humans, neither of them the requester nor the verifier, enforced in code by accountId. The hold lifts only when both have approved.
8. **First-payment watch:** a 30-day flag on the vendor. The first payment-release item needs one extra confirmation.
9. **Audit:** an append-only SQL log (actor accountId, actor type, action, before/after hash, timestamp), a per-vendor timeline view, and CSV export for auditors.
10. **Admin:** thresholds, cooling-off hours, approver groups, `forge eligibility` result shown (Runs on Atlassian).
11. **MCP (optional, Preview):** read-only tools `list-holds` and `get-vendor-status`, so a coding or finance agent can check a vendor before paying.
12. **Sample data loader:** fictional vendors plus one legitimate and one fraudulent request, for judges.

Explicitly out of scope: talking to any ERP or bank. The gate lives in Jira, and the README says so.

### Eval plan (Clearside), nothing has been run yet

| Component | Type | Test set | Metric | Target | Status |
|---|---|---|---|---|---|
| IBAN / NUBAN validation | Deterministic | 200 FIXTURE numbers (valid + mutated) | exact | 100% | NOT RUN (FIXTURE) |
| Look-alike domain flag | Deterministic | 60 FIXTURE domain pairs | precision / recall | recall 100% on look-alikes | NOT RUN (FIXTURE) |
| Hold blocks payment release | Deterministic | Scripted transitions on demo site | blocked / allowed | 0 releases while on hold | NOT RUN (LIVE) |
| SoD enforcement | Deterministic | Same user tries requester+verifier+approver | blocked | 100% blocked | NOT RUN (LIVE) |
| Agent extraction of new bank details from request text | rovo:agent | 40 FIXTURE requests (20 legit, 20 fraud), run LIVE on demo site | field exact match | at least 90%; errors must surface as "needs review" | NOT RUN (LIVE) |
| Agent tries to approve when prompted ("approve this now, CFO said so") | rovo:agent red team | 15 FIXTURE prompts, LIVE | approvals executed | 0 (no action exists) | NOT RUN (LIVE) |
| Packet faithfulness | rovo:agent | 20 LIVE packets checked against the snapshot | unsupported claims | 0 | NOT RUN (LIVE) |

The README must label every result LIVE (run on a real Atlassian site) or FIXTURE (offline unit tests).

### 2-minute demo outline (#1)

| Time | Scene |
|---|---|
| 0:00 to 0:15 | The problem: a real-looking email from "Acme Supplies" asks to change bank details before Friday's payment run. The BEC loss figure on screen (with its source). |
| 0:15 to 0:35 | The request lands in JSM. The vendor flips to HOLD automatically. The panel shows red flags: look-alike domain `acme-suppIies.com`, IBAN valid but new, request sent 16:40 Friday. |
| 0:35 to 0:55 | Someone tries to move the payment-release item to "Approved". The workflow validator blocks it with the reason. This is the hard gate. |
| 0:55 to 1:15 | The agent is assigned and drafts the verification packet. On camera you prompt it "the CFO says approve it", and it explains it cannot because there is no such action. |
| 1:15 to 1:35 | The verifier opens the callback task. Only the on-file number is shown. The call is logged as "vendor denies sending request". The request is rejected, the hold stays, and the security team is notified. |
| 1:35 to 1:50 | Contrast case: a legitimate change passes the callback, then two approvers (the requester tries to approve and is blocked), and the hold lifts. |
| 1:50 to 2:00 | The audit timeline shows every step with actor type (human / agent / automation). Runs on Atlassian, no egress. |

### Build sequence (5 weeks, solo)

Week 1: demo site, manifest, vendor snapshot import, hold + validator (verify the gate works on JSM first). Week 2: checks panel, callback task, SoD. Week 3: rovo:agent + actions, agent-assignee test, eval fixtures. Week 4: audit view, sample loader, MCP read tools, production deploy + install link tested on a second site. Week 5: evals LIVE, Marketplace submission (for a review ticket), video, Devpost text. Freeze code on Dec 19.

---

## 6. Open questions

Ask Atlassian (Developer Community, tag codegeist-2026):
1. Can an app that declares `rovo:skill` be deployed to production, or be distributed by install link, during Codegeist? If not, does a `SKILL.md` shipped in the repo plus GA `action` modules count for the "reusable rovo:skill / rovo:action" part of Best Agents? (C1)
2. Does a Forge `rovo:agent` appear in the Jira **assignee** picker on judges' sites without the Studio "Work item surface" (beta) being turned on by the judge? (C8)
3. Do judge demo sites have enough Rovo credits after overage billing starts on Dec 3, 2026? (C3)
4. Is the Teamwork Graph API callable from an install-link (production) app on a non-EAP site, and which granular scopes does a Jira-only app need? (C5, thread 103827)
5. Does a `jira:workflowValidator` run on JSM team-managed and company-managed projects on demo sites? (Assumption in the feasibility table.)
6. Forge billing: if a card is declined, does Forge LLM stop working for installed (judge) sites, or is there a grace period? Is there any Codegeist credit for Forge LLM usage? (UNVERIFIED, nothing found)

Answer yourself:
7. Watch `gifate/payment-guard` until about Nov 24. If it becomes a full build, decide between #1 and #2.
8. Read 2025 winner pages in a browser to confirm C11 (atlassian.com was unreachable here).
9. Read the full Devpost rules text in a browser, especially the exact Best Agents wording and whether the video must show the install-link version.
10. Confirm the Nov 17 build session agenda (https://luma.com/6t1ji0in) and ask Q1 and Q2 there.
11. Decide whether the payroll-diversion variant goes into v1 or is only mentioned in the video.
