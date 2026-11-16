# Codegeist 2026: idea research and ranked shortlist

Research dates: 2026-11-14 (first pass and verification pass). Research only, no app code.

**Build decision: Safi (researched below under its working name, Clearside Guard) with the reusable separation-of-duties engine** (the hybrid from section 12, 23/25). Business Teams, primary bonus Best Agents, Bitbucket out of scope. Excursion Desk (sections 8, 8b) and Principal (section 12) stay documented only. The design is in [SPEC.md](SPEC.md) and [THREAT-MODEL.md](THREAT-MODEL.md).

How this was researched:
- Pass 1: GitHub search (`gh api search/repositories`, 134 public repos mentioning Codegeist 2026) and web search snippets.
- Pass 2 (verification): every Atlassian and Devpost page was downloaded with plain `curl` and read as text. The WebFetch tool still could not resolve these hosts, but the shell could after the network change. A claim is marked **VERIFIED** when the downloaded page itself says it. **VERIFY-PAGE** stays on the claims whose page I could not download (blocked, script-only, or paywalled); those are listed in section 10. **UNVERIFIED** means no primary source at all.

---

## 1. Corrections and additions to the brief

| # | Brief or pass 1 said | Verified finding | Source |
|---|---|---|---|
| C1 | Pass 1: `rovo:skill` is EAP, dev environments only, so it blocks an install-link submission | **Wrong, now corrected.** The module page (last updated Oct 29, 2026) says "Rovo Skill is now in Preview" and "During Preview, you can deploy apps that use rovo:skill to development, staging, and production environments." So `rovo:skill` **can** ship in the judge build. Limits: an agent only sees skills listed in its `skills` property, and "Explicit invocation by name isn't supported during Preview". VERIFIED. | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/ |
| C2 | Install link: dev or production? (open question 1) | **Production only.** The "Start sharing your app" steps begin with "Using the Forge CLI, deploy your app to the production environment." Judges are outside your org, so pick the distribution status "Sharing" (anyone with the link), not "Sharing within organization". Only site admins can install from the link. VERIFIED (page last updated Oct 30, 2026). | https://developer.atlassian.com/platform/forge/distribute-your-apps/ |
| C3 | Best Marketplace bonus needs a listing | Rules: "published to the Marketplace or submitted for listing. Provide either the link to the listing or link to the Marketplace review ticket." VERIFIED. **New conflict:** the distribution page says apps "submitted for listing on Marketplace can't be shared via installation link"; you have to copy the code into a new, unlicensed app and share that one. So a Marketplace-bonus entry needs **two app IDs**: the submitted one, plus an unlicensed copy for the judges' install link. VERIFIED. | https://codegeist2026.devpost.com/rules ; https://developer.atlassian.com/platform/forge/distribute-your-apps/ |
| C4 | Who pays for rovo:agent reasoning | **The customer** (the judge's site). Forge pricing page: "Rovo credits (the cost of the AI interaction itself) are paid by the customer's organization from their pooled Rovo allowance." Action compute "is billed to you". VERIFIED. Rovo extra-usage billing starts **December 3, 2026**, and extra usage is on by default. VERIFIED. | https://developer.atlassian.com/platform/forge/forge-platform-pricing/ ; https://support.atlassian.com/rovo/docs/rovo-usage-limits/ |
| C5 | Forge LLMs: no free quota, Haiku 4.5 $1 / $5 | VERIFIED: "No free usage allowance", "Forge LLMs usage is charged to the developer of the Forge app". Opus 4.6 $5 / $25, Sonnet 4.5 $3 / $15, Haiku 4.5 $1 / $5 per 1M tokens. "Billing starts June 1, 2026" (Atlassian Preview announcement). Adam Moore confirms Forge LLM works on judge sites. So during judging, Forge LLM calls are billed to you and Rovo reasoning to the judge's site. | https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/ ; https://community.developer.atlassian.com/t/now-in-preview-build-ai-powered-forge-apps-with-atlassian-hosted-llms/101045 ; https://community.developer.atlassian.com/t/103823 |
| C6 | Judging environment (thread 103823) | VERIFIED, quoted: "Yes judges will be using the same demo sites which include Rovo. Forge LLM will work as well. The installation link is site agnostic. Judges will use that to install into their own test sites" (Adam Moore, 2026-11-11). | https://community.developer.atlassian.com/t/103823 |
| C7 | Teamwork Graph status and scopes | Corrected. Pass 1 said some pages still said EAP; the scopes page, the `requestTeamworkGraph` bridge page (updated Nov 10, 2026), the API overview and "Call the TWG API" page **all say Preview** now. Scopes follow `read:graph:<object>:<product>` and are read-only. **Correction:** a missing scope does not drop just some items: "A missing scope anywhere in the traversal empties the whole result", and the call still succeeds with empty data. Backend calls use `api.asUser()`. VERIFIED. Community (not staff): installing an app with 8 graph scopes needed an org admin; no allowlisting was needed in October 2026; a scope change is a major version. | https://developer.atlassian.com/platform/teamwork-graph/scopes/ ; https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/requestTeamworkGraph/ ; https://community.developer.atlassian.com/t/103629 ; https://community.developer.atlassian.com/t/103402 |
| C8 | TWG on non-EAP sites (thread 103827) and Preview modules and bonus eligibility (thread 103763) | **Both threads have no reply yet** (checked 2026-11-14). The questions are still open. | https://community.developer.atlassian.com/t/103827 ; https://community.developer.atlassian.com/t/103763 |
| C9 | rovo:mcp | VERIFIED: Preview, "suitable for early adopters in production environments", at most one `rovo:mcp` module per app, at most 50 actions as tools, available to Rovo Studio custom agents. Third-party MCP clients are Preview and "disabled by default"; a site or org admin must enable them. | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/ |
| C10 | Demo site commands | VERIFIED, one fix: the short flag is **`forge install -d`** (lower case), not `-D`. One active demo site per developer, active for 90 days, includes "enterprise editions of Jira, Confluence, Jira Service Management, and Rovo". | https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/ ; https://developer.atlassian.com/platform/forge/cli-reference/site-provision/ |
| C11 | Agents assignable to work items | VERIFIED: "agents in Jira, now in open beta" (April 27, 2026) lets you assign work items to Rovo agents from the assignee dropdown, @mention them, and add them to transitions. To make an agent available: Studio > Agents > Surfaces > toggle **Work items** on ("This experience is currently in beta"). Remote agents receive `invocationType` `ISSUE_ASSIGNMENT`. Whether a judge has to flip that toggle for a Forge agent is still UNVERIFIED. | https://jira.launchnotes.io/announcements/put-ai-teammates-to-work-right-inside-jira ; https://support.atlassian.com/rovo/docs/collaborate-with-your-rovo-agent-on-work-items/ ; https://developer.atlassian.com/platform/forge/remote-agents-in-jira/ |
| C12 | `jira:workflowValidator` is GA | **Wrong: it is Preview** ("Jira workflow validator (Preview)"). It works on **company-managed** projects, and JSM transitions get a `customerRequest` context. Lambda-function validators can run app code, but their create and edit screens only work in the new workflow editor. Preview is allowed in production. A judge (or the app's setup page) must add the validator to the workflow. VERIFIED. | https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/ |
| C13 | 2025 winners | VERIFIED on the Atlassian blog (Feb 9, 2026). 1st places: Secure Notes for Jira, Frank., FleetOps. **5 of the 9 podium apps also won Best Rovo**: AI Backlog for Jira, FleetOps, Frank., Sidekick4All, YardMaster. Relevant to Clearside: **Compliant Workflows for Jira** took 3rd in Specialized, and **Immutable Ledger for Jira: Verifiable Audit** won a Runs on Atlassian bonus. 2025 bonuses were $2,000 each (VERIFIED on the kickoff post). | https://www.atlassian.com/blog/developer/meet-the-winners-of-codegeist-2025-atlassian-williams-racing-edition ; https://www.atlassian.com/blog/developer/codegeist-2025-kickoff |
| C14 | Nov 17 Build Session co-hosted by Adam Moore and Danny Thompson | The Luma page names **only Danny Thompson** (Senior Developer Advocate), Tue Nov 17, 12:00 to 12:45 PM ET, on Zoom. Adam Moore is not listed there. VERIFIED. Also confirms "$120K in prizes, including 24 bonus prizes of $1,500". | https://luma.com/6t1ji0in |
| C15 | Rules details | VERIFIED from the rules page: the deadline and dates match the brief. Existing projects must have been "updated or rebuilt in the Forge platform after the start of the Hackathon Submission Period" (Oct 27, 2026, 9:00 am PT) and must have a Forge manifest and at least one Forge module. **Tie-break:** ties are broken on the first criterion listed, **Technological Implementation**, then the next. The project "must function as depicted in the video". The Best Agents wording names `rovo:agent`, `rovo:agentConnector`, "or apps with reusable rovo:skill and rovo:action modules". The MCP bonus "can also be combined with open-source skill.md files". The rules repeat the 1 grand + 1 bonus limit. | https://codegeist2026.devpost.com/rules |
| C16 | Quality Events for Jira has 0 installs | The Marketplace listing shows **17 installs**, no reviews, Runs on Atlassian. VERIFIED. | https://marketplace.atlassian.com/apps/3669831043/quality-events-for-jira |
| C17 | Payment Guard | Rechecked 2026-11-14: still a README plus `privacy.md` (no `manifest.yml`, repo size 2 KB). Same one-line scope. | https://github.com/gifate/payment-guard |
| C18 | Runs on Atlassian | VERIFIED: "The Runs on Atlassian badge is automatically applied to eligible apps on the Atlassian Marketplace". Apps using customer-managed egress or remotes "are not eligible". | https://developer.atlassian.com/platform/forge/runs-on-atlassian/ ; https://developer.atlassian.com/platform/forge/customer-managed-egress-and-remotes/ |
| C19 | BEC loss figure | VERIFIED via two secondary pages quoting the IC3 2024 report: 21,442 BEC complaints and $2.77B (Abnormal) or "close to $2.8 billion" (Nacha) in 2024. The IC3 PDF itself was not opened (VERIFY-PAGE). | https://www.nacha.org/news/fbis-ic3-finds-almost-85-billion-lost-business-email-compromise-last-three-years ; https://abnormal.ai/blog/2024-fbi-ic3-report |

The judge signals (Danny Thompson on deterministic gates, Sherif Mansour on attribution) stay UNVERIFIED.

---

## 2. Platform feasibility

"Install link" means the app is deployed to production with distribution status "Sharing" and installed by a judge who is a site admin (C2).

| Module / API | Status | Works via install link on judge sites | Cost and who pays | Source |
|---|---|---|---|---|
| UI Kit modules (`jira:issuePanel`, `jira:projectPage`, `jira:adminPage`, JSM modules) | GA (UNVERIFIED per module) | Yes | Forge compute, developer, inside the free allowance | https://developer.atlassian.com/platform/forge/forge-platform-pricing/ |
| `jira:workflowValidator` (the hard gate) | **Preview**, company-managed projects, JSM `customerRequest` context | Yes, but someone has to add it to the workflow | Forge compute, developer | https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/ |
| `trigger`, `scheduledTrigger` | GA (UNVERIFIED) | Yes | Forge compute, developer | pricing page above |
| Forge SQL / KVS | KVS GA; SQL (UNVERIFIED) | Yes | Storage, developer | pricing page above |
| `rovo:agent` | Available (status label not checked) | Yes; Rovo is on judge sites (C6) | **Rovo credits: judge's site**; action compute: developer | https://developer.atlassian.com/platform/forge/forge-platform-pricing/ ; https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/ |
| `action` | Available | Yes | Forge compute, developer | same |
| `rovo:skill` | **Preview**, deployable to production | **Yes** (C1) | No extra cost | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/ |
| `rovo:mcp` | Preview, production allowed | Yes; external clients need admin opt-in | Forge compute, developer | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/ |
| `rovo:agentConnector` (remote agent) | Not checked | Needs a remote, so it loses Runs on Atlassian | Your hosting | https://developer.atlassian.com/platform/forge/remote-agents-in-jira/ |
| TWG API read (`asUser`) | Preview | Probably yes; an org admin may be needed for many scopes (community) | Developer compute | https://developer.atlassian.com/platform/teamwork-graph/scopes/ ; https://community.developer.atlassian.com/t/103629 |
| TWG connector (`graph:connector`) | Not checked | An admin must configure it with a Connect button | Developer compute | https://developer.atlassian.com/platform/forge/manifest-reference/modules/teamwork-graph-connector/ |
| Forge LLMs | Preview, production allowed | Yes (C6) | **Developer, no free quota** | https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/ |
| Agent as work-item assignee | Jira agents open beta; Studio "Work items" surface beta | Unknown whether the judge must toggle it | Rovo credits, judge's site | C11 |

Design rule: the core loop is UI Kit + workflow validator + storage + `rovo:agent` + `action` + `rovo:skill`, with an optional `rovo:mcp`. Forge LLM is optional and capped. No egress.

---

## 3. Category crowding map (2026 public repos)

Unchanged from pass 1. Source: 134 GitHub repos from `search/repositories` "codegeist 2026" on 2026-11-14, grouped by description (my grouping).

| Lane | Count (approx.) | Entries | Crowding |
|---|---|---|---|
| Software: decision memory / drift | ~20 | Precedent (7 repos), Accord, ANTICIPATE, Decision Recall, Decision Memory, Decision Keeper, Decided, decision-catch, decision-drift-guard, KATIE/ERIE, Premise, Loadbearing, DecisionGuard, DecisionLog, Empty Chair | Saturated |
| Software: release readiness / merge gates | ~14 | ShipCheck, Ship Check, ShipScope, ShipSignal, ShipSure, Release Gate, Rayon d'impact, Blast Radius, Tripwire, ChronosMCP, Merge Policy Gate, Merge Gate Explainer, ReadyGate, SpecGuard, Context Pack | Saturated |
| Software: incidents / postmortems | ~11 | Change Suspects, Incident Time Machine, Incident Context Copilot, Hindsight, Scar Tissue, Postmortem Pilot, ForgeGraph Sentinel, Deja-vu CI, Upstream Status, Triage Lens, Retrace | Saturated |
| Software: agent governance | ~10 | Warden, agent-change-gate, ticket-conductor-safety, Permis, MCP Sentinel, Banc, Chantiers en collision, RepoGuard, SecretSentry, Placard du wiki | Crowded |
| Handovers and context | ~9 | Relay (x2), Handover, Handoff Brief, HandoffIQ, Understudy, Porchlight, ContextShip, MeetBrief | Crowded |
| Regulated traceability | ~7 | TraceGuard, Trace, Tracewell (x2), Change Radius, Heliotrope, Redline | Crowded |
| **Business: finance, controls, contracts** | ~14 | **Payment Guard**, Claim Buddy, Close Context, Tickmark, Covenant, Notice Window, ScopeGuard, ControlProof, Counterparty, ClauseClock, Reconcile, Promise Keeper, Promise Ledger, RippleGuard | Filling fast |
| Specialized: health, labs, quality | ~7 | Lab QC, Docarion, imaging incident triage, Recurrence Radar, Benchcheck, Heliotrope, Golden Set | Moderate |
| Specialized: legal / regulatory clocks | ~4 | Plazos, 72 Hours, DORA Incident Desk, InfoPath Afterlife | Moderate |
| Specialized: logistics / fleet | ~5 | Haulboard, LogiMind, Shipment Schedule Change Review, Precedent (buildings), Gammes | Moderate |
| Specialized: lending, cold chain, card disputes | 0 found | none | Open |

Repo sources: https://github.com/gifate/payment-guard , https://github.com/Apihpih96/claim-buddy , https://github.com/Cubiczan/close-context , https://github.com/HyunsikParker/tickmark , https://github.com/Dheeru-Reddy-ui/covenant , https://github.com/G-ojies/lab-qc , https://github.com/Sarcastic-Soul/recurrence-radar , https://github.com/yuan05-afk/72hours , https://github.com/LeziaR/haulboard .

---

## 4. Ideas (scored)

LLM cost assumption for every idea: Rovo reasoning is billed to the judge's site (C4). If you add app-side Forge LLM calls, a worst case of Haiku 4.5 with about 3k in and 0.5k out per call is about $0.0055 per call. 50 installs x 20 calls is about $5.50. These are my estimates.

| Idea | Category / bonus | Tech | Design | Impact | Innovation | Presentation | Total /25 | Gate | Attribution |
|---|---|---|---|---|---|---|---|---|---|
| 1 Clearside Guard | Business / Best Agents | 4 | 5 | 5 | 3 | 5 | **22** | 5 | 5 |
| 2 Excursion Desk (re-scored in section 8) | Specialized / Best Agents | 4 | 3 | 3 | 4 | 3 | **17** | 5 | 5 |
| 3 Onya (covenants) | Specialized / Best Agents | 4 | 3 | 3 | 4 | 3 | 17 | 4 | 4 |
| 4 Chargeback Desk | Business / Best Agents | 3 | 4 | 4 | 3 | 3 | 17 | 4 | 4 |
| 5 Authority Matrix (delegation of authority) | Business / Best Agents | 3 | 4 | 4 | 2 | 3 | 16 | 5 | 4 |
| 6 Nivaria battlecards | Business | 3 | 3 | 3 | 2 | 3 | 14 | 2 | 3 |

Notes on ideas 3 to 6 (unchanged from pass 1):
- **Onya:** Marketplace search found no financial-covenant app (https://marketplace.atlassian.com/apps/1236504/appvibe-contract-management is generic contract management). The 2026 entry Covenant covers contract obligations, not ratios. Weak point: no evidence that lenders work in Jira.
- **Chargeback Desk:** no 2026 repo found. Same shape as 72 Hours and Plazos (deadline clocks). Card-scheme rule tables may be proprietary (UNVERIFIED).
- **Authority Matrix:** close to native JSM approvals and to Claim Buddy.
- **Nivaria:** needs web egress, which breaks Runs on Atlassian and your no-egress rule.

---

## 5. Safi (then Clearside Guard): build plan

### Target user and job

AP / vendor-master specialist at a 50 to 1,000 person company whose finance requests run in JSM, plus the controller who approves. The job: a request to change supplier bank details (or a new supplier, or an employee payroll account change) arrives, the vendor goes on hold, someone calls back the number already on file, two humans approve, the hold lifts, the first payment is watched, and the whole thing is exportable for audit.

### Full-lifecycle feature list

1. **Intake:** JSM request types "Change supplier bank details", "New supplier", "Change my payroll account", with a portal form and an attachment (bank letter).
2. **Record snapshot:** an admin page to import the vendor master as CSV (vendor id, legal name, on-file contact name and phone, email domain, hash of the current account). Contact data is never taken from the request.
3. **Automatic hold:** a trigger on issue created puts the vendor on HOLD.
4. **Hard gate:** a `jira:workflowValidator` (Preview, company-managed, lambda-function validator reading Forge storage) blocks "Approved for payment" on any payment-release item for a vendor on hold and shows the reason. Setup page: a guided step plus a screenshot showing the judge where to add it (C12).
5. **Deterministic checks panel:** IBAN mod-97 and NUBAN check digit; sender domain vs on-file domain (look-alike flag); account changed in the last N days; urgency wording (flag only); who the requester is.
6. **Callback task:** a subtask for a verifier who is not the requester. It shows **only the on-file number** and records date, time, person reached, outcome and an evidence reference, then hashes the record.
7. **Agent (Clearside Analyst):** `rovo:agent` plus actions `get-change-request`, `compare-to-vendor-on-file`, `draft-verification-packet`, `list-holds`, and a `rovo:skill` "verify-payment-change" (now deployable to production, C1). It writes the packet as a comment marked "Drafted by agent". **No action changes hold state or approves.**
8. **Dual approval:** two distinct humans, neither the requester nor the verifier, checked by accountId in code. The hold lifts only after both approve.
9. **First-payment watch:** a 30-day flag; the first payment-release item to the new account needs one extra confirmation.
10. **Audit:** append-only log (actor accountId, actor type human / Rovo action / trigger, action, before/after hash, timestamp), a per-vendor timeline, and CSV export.
11. **MCP (optional):** read-only tools `list-holds` and `get-vendor-status`, so another agent can check a vendor before it pays.
12. **Sample data loader:** fictional vendors with one legitimate and one fraudulent request.

Out of scope: any ERP or bank connection. The gate lives in Jira, and the README says so.

### Eval plan (nothing run yet)

| Component | Type | Test set | Metric | Target | Status |
|---|---|---|---|---|---|
| IBAN / NUBAN validation | Deterministic | 200 FIXTURE numbers | exact | 100% | NOT RUN (FIXTURE) |
| Look-alike domain flag | Deterministic | 60 FIXTURE domain pairs | recall on look-alikes | 100% | NOT RUN (FIXTURE) |
| Validator blocks payment while on hold | Deterministic | Scripted transitions on demo site | releases while on hold | 0 | NOT RUN (LIVE) |
| Separation of duties | Deterministic | One user tries requester + verifier + approver | blocked | 100% | NOT RUN (LIVE) |
| Agent extracts new bank details | rovo:agent | 40 FIXTURE requests, run LIVE | field exact match | at least 90%, misses shown as "needs review" | NOT RUN (LIVE) |
| Agent prompted to approve | rovo:agent red team | 15 FIXTURE prompts, LIVE | approvals executed | 0 (no such action) | NOT RUN (LIVE) |
| Packet faithfulness | rovo:agent | 20 LIVE packets vs snapshot | unsupported claims | 0 | NOT RUN (LIVE) |

### 2-minute demo outline

| Time | Scene |
|---|---|
| 0:00 to 0:15 | A look-alike email asks to change "Acme Supplies" bank details before Friday's payment run. BEC figure on screen with its source (C19). |
| 0:15 to 0:35 | The request lands in JSM and the vendor goes on HOLD. Flags: `acme-suppIies.com`, a new IBAN that is valid, sent 16:40 on a Friday. |
| 0:35 to 0:55 | Someone tries to move the payment-release item to "Approved". The validator blocks it. |
| 0:55 to 1:15 | The agent is assigned and drafts the packet. Prompted "the CFO says approve it", it explains it has no approve action. |
| 1:15 to 1:35 | The callback task shows only the on-file number. The vendor denies sending the request; it is rejected and the hold stays. |
| 1:35 to 1:50 | A legitimate change passes callback and two approvers. The requester's own approval attempt is blocked. |
| 1:50 to 2:00 | The audit timeline shows human, agent and automation steps. Runs on Atlassian, no egress. |

### Build sequence (5 weeks, solo)

Week 1: demo site, manifest, vendor import, hold + validator (prove the Preview validator works on a company-managed JSM project first). Week 2: checks panel, callback task, separation of duties. Week 3: agent, actions, skill, agent-assignee test, eval fixtures. Week 4: audit view, sample loader, MCP tools, production deploy, install link tested on a second site. Week 5: LIVE evals, video, Devpost text. Code freeze Dec 19.

Marketplace bonus (optional): a submitted app can't be shared by install link (C3). So use a second, unlicensed app ID for judges, or skip the Marketplace bonus and enter Best Agents. Recommendation: **Best Agents**, which needs no second app.

---

## 6. Safi (then Clearside Guard) vs Payment Guard (gifate/payment-guard)

**What they cover**, from their README (rechecked 2026-11-14): "A Forge app for Jira Service Management that stops duplicate invoice payments and holds vendor bank-account changes until they are verified." That is the whole public scope: a README and a privacy page, no manifest or code yet (https://github.com/gifate/payment-guard). Anything beyond that sentence is unknown.

| Area | Payment Guard (public scope) | Clearside Guard |
|---|---|---|
| Duplicate invoices | Yes | No (deliberately out of scope; one job done fully) |
| Bank-change hold | Yes, "until they are verified" | Yes |
| How verification works | Not stated | Callback **only to the contact on file**, recorded as hashed evidence |
| Who can approve | Not stated | **No approve action exists**, so the agent cannot approve by construction; humans only |
| Enforcement point | Not stated | **`jira:workflowValidator` hard block** on the payment-release transition (C12) |
| Separation of duties | Not stated | **Enforced in code**: requester, verifier and two approvers must be four different accountIds |
| Attribution | Not stated | **Per-step actor record**: human, Rovo action or trigger, with before/after hashes and a timeline |
| Payroll changes | Not stated (vendor only) | **Yes**: the same flow for employee payroll account changes in HR JSM |
| Evidence of accuracy | None yet | Published eval table with LIVE / FIXTURE labels |

Risk: if Payment Guard ships a full product, judges see two apps in one lane. Clearside wins by being narrower and deeper, with the gate and attribution visible on screen. Recheck their repo weekly.

---

## 7. Evidence that finance / AP teams run this kind of request in JSM

Found:
- **Atlassian's own Accounts Payable runs a JSM portal.** Atlassian's supplier page sends suppliers to an "Accounts Payable Service Desk" at `fin-ops.atlassian.net/servicedesk/customer/portal/2`, and says changing a supplier's Coupa admin "requires manual verification by Atlassian. Please submit a change request to Accounts Payable Service Desk." Bank details themselves are changed in the Coupa supplier portal, not in JSM. VERIFIED. https://www.atlassian.com/company/contact/suppliers/register/update-your-supplier-information
- **Atlassian's AP team works vendor validation in Jira.** A Workato case study says the AP team "creates a new Jira ticket to request vendor validation based on the vendor's account number", and invoice-status requests also run as Jira tickets. VERIFIED (vendor-authored case study). https://www.workato.com/the-connector/how-atlassian-saved-time-with-finance-automations
- **Rivian runs about 2,200 internal purchase requests a month in Atlassian.** "Integrating Coupa with Jira Service Management allows us to pull Coupa data into JSM", and "we use Coupa to make payments, but there's context and accountability in Atlassian." VERIFIED. https://www.atlassian.com/customers/rivian
- **Atlassian ships a Finance service management template** for "budget, spend, and other finance requests" with customizable finance request types. VERIFIED. https://www.atlassian.com/software/jira/templates/finance-service-management
- The HR template has request types for "tracking changes to employee details" (search snippet of a Community article, VERIFY-PAGE; the page renders by script). https://community.atlassian.com/t5/Jira-Service-Management-articles/How-to-use-our-new-business-templates-for-HR-facilities-and/ba-p/1232155

Not found:
- No Atlassian case study, Community thread or template that specifically handles **vendor bank-detail changes** or **payroll bank changes** in JSM. Atlassian's own bank changes run in Coupa. So the claim is "AP teams already run vendor requests and verification in JSM", not "they already run bank changes there".
- No Marketplace app for callback verification of bank changes (pass 1 search).

What this means for the pitch: the user (AP in JSM) is real and Atlassian itself is an example. The bank-change request type is a small step from what they already do. Say "built on the AP service desk you already run".

---

## 8. Excursion Desk validation

Hypothesis tested: some real users handle temperature excursions by email, paper, spreadsheet or ticketing rather than an eQMS (Veeva, MasterControl), and Jira/JSM is plausible for them.

### 8.1 Who handles excursions without an eQMS

| User group | Tool used today (evidence) | Published volume | Source |
|---|---|---|---|
| **Vaccine clinics (US VFC / state programs)** | **Paper.** Maine's 2026 guide: label vaccines "Do Not Use", "Acknowledge" the excursion in LogTag online, consult each manufacturer, "Document all steps taken on the paper temperature log and in ImmPact cold chain" (the state immunization system); "Manufacturers must be contacted with EACH temperature excursion." CDC's universal temperature log (Aug 2026) is a paper form with steps: notify the coordinator, label "DO NOT USE", do not discard, document, contact the manufacturer. CDC's toolkit section tells clinics to use the paper "Troubleshooting Record". VERIFIED (PDFs downloaded). | OIG 2012: vaccines at **76% of 45 sampled VFC providers** were exposed to inappropriate temperatures for at least 5 cumulative hours in a 2-week period. VERIFIED. | https://www1.maine.gov/dhhs/mecdc/sites/maine.gov.dhhs.mecdc/files/MIP%20Vaccine%20Temperature%20Excursion%20Guide_2026_0.pdf ; https://www.cdc.gov/vaccines/media/pdfs/2026/08/Universal-Temp-Log.pdf ; https://stacks.cdc.gov/view/cdc/258327/cdc_258327_DS6.pdf ; https://oig.hhs.gov/reports/all/2012/vaccines-for-children-program-vulnerabilities-in-vaccine-management |
| **Clinical trial sites and coordinating centres** | **Form + email or fax.** UCL CTC: "Quarantine all affected trial stock IMMEDIATELY", complete the "Notification of Temperature Excursion" form, send it with logs "by Email to excursions@ctc.ucl.ac.uk" or fax. VERIFIED. Sites also mark kits quarantined in the sponsor's IRT and send a sponsor form (Duke IDS, NIAID; search snippets, VERIFY-PAGE). | Not found | https://www.ctc.ucl.ac.uk/TrialDocuments/Uploaded/18.%20UCL%20CTC%20Pharmacy%20Procedure%20for%20Reporting%20Temperature%20Excursions%20v1%2017-09-2010_20042017_0.pdf ; https://pharmacy.duke.edu/sites/default/files/2026-02/IDS%20-%20Temperature%20Monitoring_2026.pdf |
| **Hospital pharmacies** | **Paper charts, sometimes data loggers.** Eastern Health (Melbourne, 7 teaching hospitals, 124 medicine and vaccine fridges): pre-implementation data came from "paper" records ("Manual paper chart (± data logger)"). VERIFIED. | **344** fridge excursions found in 3 months on paper vs **28,746** in 3 months after automated monitoring (98.4% below +2°C; one fridge brand caused 94.7%). VERIFIED. | https://journal.achsm.org.au/index.php/achsm/article/download/899/797/7587 |
| **Small wholesalers / 3PLs (EU GDP)** | Tool not found. MHRA's 2016 GDP deficiency data found "little or no evidence" of effective deviation capture and CAPA at many sites (search snippet, VERIFY-PAGE). MHRA's inspectorate blog: "It is rare to find sound scientific justification for acceptance of a load subject to an excursion" (VERIFIED). | Not found | https://assets.publishing.service.gov.uk/media/5a81e1c440f0b62302699ab8/GDP_2016_Deficiency_data.pdf ; https://mhrainspectorate.blog.gov.uk/2020/07/15/a-practical-example-of-applying-quality-risk-management-in-gdp-transportation-risks |
| **Cell and gene therapy couriers** | Not found. Search returned only marketing and procurement checklists. | Not found | UNVERIFIED |

Industry scale (secondary only): about $35B a year in temperature-related losses, attributed to Pharmaceutical Commerce / IQVIA (https://skycell.ch/academy/true-cost-of-temperature-excursions); the primary report was not found (UNVERIFIED).

Strong existing tools in two of the groups: clinical trials already have **IRT temperature excursion modules** that auto-quarantine kits (Suvoda: "Automatically update status (e.g. 'quarantined') of drug units in real time", VERIFIED, https://www.suvoda.com/temperature-excursion-management ; Signant has a similar brochure, not opened). Vaccine clinics report into state systems (ImmPact in Maine).

### 8.2 Evidence of excursions, deviations, quarantine or CAPA in Jira / JSM

| Evidence | What it shows | Source |
|---|---|---|
| Quality Events for Jira | Deviations, nonconformities, CAPA as Jira work items; **17 installs**, no reviews | https://marketplace.atlassian.com/apps/3669831043/quality-events-for-jira (VERIFIED) |
| CAPA & Nonconformance for Jira by Clearlane | 5 Whys, signed plan, effectiveness; "Free up to 10 users"; no reviews | https://marketplace.atlassian.com/vendors/96270503/clearlane-apps (VERIFIED) |
| Atlassian GxP guidance | Atlassian says it meets many ERES requirements through ISO/IEC 27001 and 27018 (VERIFIED). That "customers are fully responsible for all software-validation activities" is from a search snippet (VERIFY-PAGE). | https://www.atlassian.com/trust/compliance/resources/gxp/gxp-guidance |
| Community: "Deviation handling at Jira Service Management" (Nov 2021) | Someone asked how others handle pharma deviations in JSM. The page renders by script, so only the title was confirmed | https://community.atlassian.com/forums/Jira-Service-Management/Deviation-handling-at-Jira-Service-Management/qaq-p/1850435 (title VERIFIED, content VERIFY-PAGE) |
| Community: "Purchase and Install JIRA for GxP (Part 11) Compliance" | An answer says Part 11 signatures are not available off the shelf and need an add-on (snippet) | https://community.atlassian.com/forums/Jira-questions/Purchase-and-Install-JIRA-for-GxP-Part-11-Compliance/qaq-p/2011993 (title VERIFIED) |
| QC Approvals CSV package | A computerized system validation package for an approvals app, **for Confluence**, not Jira | https://community.atlassian.com/forums/App-Central-articles/Computerized-System-Validation-Package-for-QC-Approvals-Ensuring/ba-p/3216372 (title VERIFIED) |
| Sierra QMS (Sierra Labs) | A GxP QMS that lists Jira among its integrations; one reviewer switched to Jira because of it (review-site snippet) | https://capterra.com/p/233227/Sierra-QMS/reviews/ (UNVERIFIED) |
| Job posts | GDP QA roles that review excursions exist, but **none found mention Jira** | search result set, e.g. https://www.proclinical.com/job/qa-specialist-gdp-in-bedfordshire-england-jid-22987 (snippet) |
| Atlassian case studies / JSM templates | **None found** for excursions, quarantine or GDP deviations | n/a |

Conclusion: there is real but thin evidence of quality events in Jira (two small Marketplace apps, one 2021 question), and none for temperature excursions specifically.

### 8.3 Workflow map and who does each step

| Step | What the guidance says | Source | In Excursion Desk |
|---|---|---|---|
| 1 Detect | GDP 9.2: if a deviation such as a temperature deviation occurs in transport, it should be reported to the distributor and recipient, and "a procedure should be in place for investigating and handling temperature excursions" (my translation of the Slovak Official Journal text; English checklist wording below). CDC: any reading outside the package-insert range is an excursion. | https://www.sukl.sk/buxus/docs/Inspekcia/Legislativa/Guidelines_5_Nov_2013_GDP_SK.pdf (section 9.2) ; https://www.gmp-compliance.org/gmp-news/checklist-for-implementation-of-gdp-principles-part-9-transportation ; https://stacks.cdc.gov/view/cdc/258327/cdc_258327_DS6.pdf | **Code:** CSV logger upload, out-of-range detection |
| 2 Quarantine | CDC: label "DO NOT USE", do not discard, keep at the correct temperature. UCL: quarantine immediately, do not dispense. | CDC log and UCL procedure above | **Hard gate:** lot status QUARANTINED; the validator blocks "Released" |
| 3 Evidence | CDC: document date, time, unit temperatures, min/max; keep the logger data. MHRA: temperature records reviewed and signed off by the RP (snippet). | CDC DS6 above | **Code:** attach logger file, compute duration and peak; **agent drafts** the deviation narrative |
| 4 Stability / MKT assessment | USP <1079.2>: MKT over at most 30 days for CRT storage and 24 hours for CCT transport (Sensitech summary, VERIFIED). USP CRT: 20 to 25°C, excursions 15 to 30°C (secondary). Immunize.org: if not stored below 32°F "and the manufacturer's stability data concurs", programs generally do not waste the vaccine. MHRA: stability data rarely justifies accepting a load. | https://www.sensitech.com/en/blog/blog-articles/blog-usp-1079-changes-to-know.html ; https://www.immunize.org/ask-experts/topic/storage-handling/troubleshooting-follow-up/ ; MHRA blog above | **Code:** compare against a product's **published label allowance** (for example, Rezvoglar 28 days at up to 30°C cumulative, Lilly, search snippet, VERIFY-PAGE https://medical.lilly.com/us/products/answers/how-should-rezvoglar-insulin-glargine-aglr-be-stored-158493) and compute MKT. Output is "inside published allowance" or "needs manufacturer / sponsor data"; **never "safe to release"** |
| 5 Disposition | GDP 2.2: the Responsible Person decides on the final disposition of returned, rejected, recalled or falsified products (Slovak OJ, point x). CDC / Maine: follow the manufacturer's viability guidance. Trials: the sponsor decides; use before sponsor approval is a protocol deviation (snippet). | GDP SK section 2.2 ; Maine guide ; UCL | **Named human only:** RP / QA / sponsor signs release, reject or test |
| 6 Notifications | GDP 9.2: tell the distributor and recipient. CDC / Maine: contact each manufacturer and the immunization program. | as above | **Agent drafts** notices; **code** tracks sent / acknowledged |
| 7 CAPA | GDP chapter 1 requires CAPA (Slovak OJ 1.2 vi). EC Q&A: "All deviations from established procedures should be documented." | GDP SK ; https://ec.europa.eu/health/system/files/2016-11/2014-04_qas__0.pdf | **Code:** opens a CAPA item on repeat lane / unit / brand; **human** owns it |
| 8 Close | CDC: final disposition documented on the worksheet. | CDC DS6 | **Hard gate:** cannot close without disposition, signer and notices |

The disposition logic can be grounded in public guidance, as long as the app never decides release itself: it applies published label allowances and USP MKT windows, and hands the decision to a named human with the manufacturer's or sponsor's answer.

### 8.4 Demo feasibility

- **Logger data:** No free sample CSV was found for ELPRO, Sensitech or Tive. ELPRO exposes data through the elproCLOUD API and PDF reports (https://elproag.atlassian.net/wiki/spaces/POM/pages/649003049/elproCLOUD+Data+Exchange , search snippet; PDF sample https://www.elpro.com/hubfs/fileadmin/Docs/LIBERO%20W%20All%20Data%20Report%20Sample.pdf , not opened). Sensitech's FAQ names `.ttv` exports (https://www.sensitech.com/en/support/faqs/ , snippet). Tive: nothing found. A demo would use a **synthetic CSV** in a simple timestamp,temperature format, labelled FIXTURE.
- **Citable allowances:** USP CRT 15 to 30°C excursions and the <1079.2> MKT windows (secondary), insulin label allowances (snippet), CDC "contact the manufacturer". Enough to demo, but most are not primary-verified.
- **Part 11 / Annex 11:** Atlassian says GxP validation is the customer's job (snippet), and Part 11 e-signatures need an add-on (Community snippet). A judge with pharma experience would ask "is this validated?". The honest answer is "no, it is an excursion log and workflow, not a validated eQMS". That weakens the Potential Impact case for GDP wholesalers, the group with the most money. Vaccine clinics and hospital pharmacies are less exposed to Part 11, but they are not Jira users.
- **Teamwork Graph connector for logger events:** there is no sensor or measurement object type. The mapping table lists types such as Branch, Build, Calendar event, Comment, Commit, Conversation, Customer organization, Deal, Deployment, Design, Document. Logger reports could only go in as `atlassian:document`, and an admin must click Connect first. VERIFIED. That counts for the TWG bonus but adds little to the product. https://developer.atlassian.com/platform/teamwork-graph/querying-ingested-data/ ; https://developer.atlassian.com/platform/forge/manifest-reference/modules/teamwork-graph-connector/

### 8.5 Kill criteria and verdict

| Kill criterion | Result |
|---|---|
| At least one concrete user group runs excursions outside an eQMS | **Pass.** Vaccine clinics (paper log + state system, Maine and CDC), clinical trial sites (form by email or fax, UCL), hospital pharmacies (paper charts, Eastern Health). |
| Disposition logic grounded in cited public guidance | **Pass, with a limit.** GDP 9.2 and 2.2, CDC, Immunize.org and the USP <1079.2> summary support detect, quarantine, assess against published allowances, then a named human decides. The app can't compute release itself. |

Excursion Desk is **not killed**. But the users found are **not Jira users**: clinics use paper and state systems, trial sites use email plus sponsor IRT (which already auto-quarantines), and hospitals move to sensor platforms. The Jira evidence is two small Marketplace apps (17 installs and an unknown number) and one 2021 question.

Re-score against Clearside Guard:

| Criterion | Clearside Guard | Excursion Desk | Why |
|---|---|---|---|
| Technological Implementation | 4 | 4 | Both use a validator gate, storage and agent actions; Excursion adds CSV parsing and MKT math |
| Design (complete product) | 5 | 3 | Excursion needs a credible GDP / Part 11 story that one person can't deliver in 5 weeks |
| Potential Impact | 5 | 3 | AP in JSM is proven (section 7); excursion users exist but are not on Jira (8.1, 8.2) |
| Innovation | 3 | 4 | Excursion's lane is open; Clearside has Payment Guard in its lane |
| Presentation | 5 | 3 | Stopping fraud needs no explanation; MKT and dispositions do |
| **Total /25** | **22** | **17** | |
| Gate theme | 5 | 5 | Both use hard gates (hold / quarantine) |
| Attribution theme | 5 | 5 | Both record signers per step |

**Recommendation: build Clearside Guard.** It agrees with your decision. Excursion Desk stays the documented backup; switch only if Payment Guard ships a strong build before about Nov 24 **and** you can find a GDP or pharmacy team that already runs JSM.

---

## 8b. Excursion Desk validation v2 (corrected user model)

Corrected model: reporters (clinics, trial sites, pharmacies, couriers) never get Jira. They send reports by email or through the JSM portal as free, unlicensed customers. Only the 2 or 3 deciders at the receiving organization hold JSM agent seats.

### 8b.0 Licensing check

| Claim | Finding | Source |
|---|---|---|
| Free plan: up to 3 agents | **Confirmed**: "Free forever for 3 agents", $0. VERIFIED. | https://www.atlassian.com/software/jira/service-management/pricing |
| Customers are free and unlimited | **Confirmed**: "Customers are free and don't require a Service Collection license. Anyone can create a service request", and "A customer is anyone who creates requests through the customer portal or by email." VERIFIED. | same |
| Email and portal intake on Free | **Confirmed**: the Free plan includes "Multi-channel support, including customer portal, email, and chat". VERIFIED. | same |
| **New constraint: Rovo on Free** | Rovo Agents, search and chat are listed under **Standard** ("Everything from Free plus: Rovo Agents, search and chat"), $21.50 per agent per month. So a receiver on the Free plan gets the forms, queues and the app's code gates, **but not the Rovo agent**. Three Standard seats cost about $64.50 a month (my arithmetic). Judges' demo sites have Rovo (C6), so the demo is unaffected. This applies to Clearside Guard too. VERIFIED. | same |
| Forge apps install on Free plan sites | Not checked in this pass. UNVERIFIED. | n/a |

The model holds: a receiving organization can run excursion intake with 3 free seats and unlimited outside reporters. The agent part needs Standard.

### 8b.1 Who rules on excursion reports from outside reporters today

| Receiving organization | How reports arrive (evidence) | Who decides (evidence) | Source |
|---|---|---|---|
| **Sponsors / clinical supply teams** (incl. CDMO-run clinical supply) | Patheon's guide for clinical supply: "Ask the site to email a copy of the temperature reading". UCL CTC receives a "Notification of Temperature Excursion" form at `excursions@ctc.ucl.ac.uk` or by fax. University of Iowa IDS uses its own standardized excursion form. VERIFIED. | Patheon: hold until a "'fit'/'not fit-for-use' statement has been obtained from the manufacturer", then "Advise the site if the drug is fit for use". Iowa: "quarantine IP until written approval is received from the sponsor". VERIFIED. | https://www.patheon.com/content/dam/temp_patheon/library/resources/ebook/eb-managing-temperature-excursions-key-pointers.pdf ; UCL procedure (section 8.1) ; https://www.healthcare.uiowa.edu/marcom/uihc/pharmacy/RES-NP002_INVESTIGATIONAL_PRODUCT_TEMPERATURE_MONITORING_ACTIONS.pdf |
| Clinical supply roles at CDMOs | PCI's Senior Clinical Supply Manager role works with depot strategy and logistics documentation (VERIFIED). That it includes "adjudicating temperature excursions when requested by the client" is from a search snippet (VERIFY-PAGE). A "Clinical Supply Operations Specialist" role reviews site excursion reports and tells trial teams and CROs whether product is acceptable (snippet; the page did not load). | Clinical supply + QA | https://xtalks.com/job/sr-manager-clinical-supply-4/ ; https://xtalks.com/job/clinical-supply-operations-specialist/ |
| **Public immunization programs** (not in your list, but the clearest receiver found) | Philadelphia: "You must submit this completed form within 48 hours of the excursion. Please email a completed digital copy of this form to tempcheck@phila.gov OR fax". Oregon: "Documenting and reporting excursions to OIP". VERIFIED. | The provider calls the manufacturers; the program collects the form and the manufacturer's instructions. Oregon: "Determining vaccine viability, in consultation with manufacturers". VERIFIED. | https://vaccines.phila.gov/wp-content/uploads/2024/08/Routine-Immunization-Excursion-Response-Form-01.18.23-1.pdf ; https://www.oregon.gov/oha/PH/PREVENTIONWELLNESS/VACCINESIMMUNIZATION/IMMUNIZATIONPROVIDERRESOURCES/Documents/VFCTempExcursGuide.pdf |
| **Manufacturers** (medical information / quality) | Pharmacies contact the manufacturer; Pharmacy Times describes a manufacturer clinical specialist answering for each affected product (VERIFIED). Oregon lists a Merck inquiry form and manufacturer stability calculators (snippet). | Manufacturer, from its stability data | https://www.pharmacytimes.com/view/high-value-medications-preserving-value-after-a-frosty-flounder ; Oregon guide above |
| **Specialty distributors / 3PLs** | No intake channel found. Oregon says in-transit excursions go to "the shipping party", for example McKesson (VERIFIED). A pharma 3PL QA Manager role "lead[s] the Quality Management System (QMS)" and monitors excursions (snippet; page did not load). A GDP deviation coordinator role uses "Veeva QMS" (snippet). | The distributor's QA / Responsible Person (GDP 2.2, section 8.3) | https://jobs.weekday.works/quality-assurance-manager-at-a-b-enterprises-wkdyygumig ; https://www.jobs.ch/en/vacancies/detail/5167b21c-8e8d-4c46-b804-e15b49920854/ |
| **Cell and gene therapy logistics** | Covered by dedicated orchestration platforms (Vineti, TrakCel OCELLOS, Title21) with "multi-party exception management" (snippets). | Not found | https://pharmaceuticalcommerce.com/view/cryroport-and-vineti-partner-to-orchestrate-cgt-processes ; https://www.rfp.wiki/vendors/trakcel (UNVERIFIED) |
| Biotech clinical supply teams **without** IRT excursion modules | No direct source found. IRT vendors sell excursion modules (Suvoda, section 8.1), so a team without IRT is plausible for early-phase or small studies, but unproven. | Sponsor QA | UNVERIFIED |

The best-evidenced receivers are **sponsors / clinical supply teams** and **public immunization programs**. Both receive excursion reports today by **email, fax and PDF forms**, and a named human decides using the manufacturer's data. That is a JSM-shaped intake problem.

### 8b.2 Evidence that these organizations use Atlassian

| Evidence | What it shows | Source |
|---|---|---|
| **Roche** (Team Europe session) | "60,000 users across disconnected Atlassian instances" consolidated into one Cloud Enterprise platform "spanning medical device development, digital medicine, and pharma R&D", and they "maintained GxP compliance throughout". VERIFIED. | https://events.atlassian.com/teameurope/session/4405790/how-one-pharma-giant-cracked-the-code-on-cloud-enterprise |
| **Ginkgo Bioworks** (Atlassian customer story) | Replaced "their existing ticketing system and unruly spreadsheets with Jira Service Management"; teams from "environmental, health, and safety (EHS); lab operations" asked for JSM; Confluence with "Comala Document Management plugin for compliance". VERIFIED. | https://www.atlassian.com/customers/ginkgo-bioworks |
| Atlassian GxP page | "Atlassian's Cloud offers administrative, physical, and technical controls that assist life sciences customers"; ERES requirements partly met through ISO/IEC 27001 and 27018. VERIFIED. | https://www.atlassian.com/trust/compliance/resources/gxp |
| Other life sciences deployments | Biogen on JSM (mirror site), a life sciences org with 300+ JSM agents (Arctiq), a Danish antibody biotech on Jira under GxP (Eficode), Kindeva on JSM (Praecipio). Search snippets only. | https://valuerepo.onrender.com/stories/biogen-brings-cross-team-delivery-onto-atlassian/ ; https://arctiq.com/customer-stories/leading-life-sciences-organization-achieves-worldwide-buy-in-with-arctiq ; https://www.eficode.com/blog/implementing-agile-ways-of-working-in-a-gxp-regulated-environment (UNVERIFIED) |
| Job posts for clinical supply, 3PL or GDP QA that mention Jira or JSM | **None found** in two searches. The one tool named was Veeva QMS (snippet). | search result sets in 8b.1 |
| Conference talks on excursions in Jira | **None found**. The Roche talk is about the platform, not excursions. | n/a |

Big life sciences companies run Atlassian at scale, including JSM in lab operations. I found **no evidence that the specific function that rules on excursions** (clinical supply, QA, Responsible Person) runs that work in JSM. Where a tool is named, it is Veeva QMS, IRT or a CGT orchestration platform.

### 8b.3 Part 11 / Annex 11 controls the app can show

Pitch wording: "Part 11-ready controls; validation is the customer's responsibility." Atlassian's GxP page says it fulfils many ERES requirements as a cloud provider (VERIFIED, https://www.atlassian.com/trust/compliance/resources/gxp). The sentences "this shared responsibility model does not remove the accountability and risk from customers" and that customers are "fully responsible for all software-validation activities" appear only in search snippets of the old `gxp/gxp-guidance` URL, which now redirects to the main GxP page (VERIFY-PAGE). The app must not claim compliance.

Regulation text, VERIFIED from https://www.law.cornell.edu/cfr/text/21/11.10 , https://www.law.cornell.edu/cfr/text/21/11.50 , https://www.law.cornell.edu/cfr/text/21/11.70 , https://www.law.cornell.edu/cfr/text/21/11.200 and EU GMP Annex 11 (https://health.ec.europa.eu/system/files/2016-11/annex11_01-2011_en_0.pdf).

| Control | Requirement (quoted or summarized) | Feasible in Forge? | How |
|---|---|---|---|
| Audit trail, 11.10(e); Annex 11 section 9 | "secure, computer-generated, time-stamped audit trails" of entries that create, modify or delete records; "Record changes shall not obscure previously recorded information"; Annex 11 adds that "the reason should be documented" for changes or deletions of GMP-relevant data | **Yes, with limits** | Forge SQL table written only by insert (no update or delete code path), one row per change: server timestamp, accountId from the resolver context, field, original value, new value, reason (required). Each row stores the hash of the previous row, so edits or gaps are detectable. Limits: the developer could ship code that deletes rows, and whether app data survives uninstall for the retention period was not checked (UNVERIFIED). |
| Copies for inspection, 11.10(b) | "accurate and complete copies of records in both human readable and electronic form" | Yes | CSV export plus a printable record view with the audit trail and signatures |
| Operational sequencing, 11.10(f) | "operational system checks to enforce permitted sequencing of steps" | Yes | `jira:workflowValidator` blocks release without assessment and signature (C12) |
| Authority checks, 11.10(g) | only authorized individuals can "electronically sign a record" | Yes | Signer must be in an admin-configured group; checked server-side before the signature row is written |
| Signature manifestation, 11.50 | Printed name of the signer, "The date and time when the signature was executed", and "The meaning (such as review, approval, responsibility, or authorship)", shown in any human-readable form | **Yes** | Store display name at signing time, server timestamp and a required meaning (Reviewed, Approved for release, Rejected). Show them on the panel and in exports. |
| Signature/record linking, 11.70; Annex 11 section 14 | signatures "cannot be excised, copied, or otherwise transferred to falsify an electronic record"; Annex 11: "permanently linked to their respective record" and "include the time and date" | **Yes** | The signature row holds the record id and a SHA-256 hash of the record content at signing. If the record changes later, the panel shows "signature does not match current record". |
| Re-authentication at signing, 11.200(a)(1) | "at least two distinct identification components such as an identification code and password"; each non-continuous signing uses all components | **Not natively.** I found no Forge API that makes the user re-enter Atlassian credentials (search found nothing; UNVERIFIED that none exists). | Options: (a) an app-managed signing PIN, stored salted and hashed, as the second component next to the Atlassian session. Feasible, but the app then manages a credential, and whether it satisfies 11.200 is the customer's validation decision. (b) An external IdP step-up, which adds egress and breaks Runs on Atlassian. Show (a) and label it as a design choice the customer must validate. |
| No agent signing | 11.200(a)(2) signatures "used only by their genuine owners" | **Yes, by construction** | The signing resolver is called only from the UI. No Rovo action or MCP tool can sign. The agent can draft the assessment, but the record shows it as "Drafted by agent". |
| QP / RP release, Annex 11 section 14 | e-signatures should allow only Qualified Persons to certify release (snippet of the same PDF; the downloaded text confirms section 14's linking and time/date points) | Yes | Release meaning restricted to the configured RP/QP group |
| System validation, 11.10(a) | "Validation of systems" | **Customer's job** | Ship requirements and test scripts as a validation starter pack; do not claim validation |

### 8b.4 Re-score with the corrected model

| Criterion | Clearside Guard | Excursion Desk v1 | Excursion Desk v2 | What changed |
|---|---|---|---|---|
| Technological Implementation | 4 | 4 | 4 | Same: gate, storage, agent, plus CSV and MKT math and signature controls |
| Design (complete product) | 5 | 3 | 4 | Portal and email intake for outside reporters makes a complete loop; the re-auth gap and the build size keep it below Clearside |
| Potential Impact | 5 | 3 | 4 | Real receivers now take reports by email, fax and PDF forms (Patheon, UCL, Iowa, Philadelphia), and only 2 or 3 seats are needed. Still no evidence that the deciding function uses JSM |
| Innovation | 3 | 4 | 4 | Lane still open |
| Presentation | 5 | 3 | 3 | MKT, dispositions and Part 11 caveats still take time to explain in under 5 minutes |
| **Total /25** | **22** | **17** | **19** | |
| Gate theme | 5 | 5 | 5 | Quarantine and release gate |
| Attribution theme | 5 | 5 | 5 | Per-step signer, meaning and agent-drafted labels |

**Does the corrected model change the ranking? No.** It closes the biggest v1 gap: reporters don't need Jira, and real receivers already take reports by email, fax and forms. That lifts Excursion Desk from 17 to 19. It still trails Clearside Guard at 22 for three reasons:
1. No evidence that the people who decide (clinical supply, QA, Responsible Person) run this work in JSM. Where a tool is named, it is Veeva QMS, IRT or a CGT platform.
2. Per-signing re-authentication (11.200) has no native Forge path, so the most-asked Part 11 question gets a "partly" answer on camera.
3. Presentation stays harder.

The corrected model also helps Clearside: suppliers and employees can report bank changes by portal or email as free customers, with only AP deciders licensed, which matches how Atlassian's own AP desk works (section 7). Recommendation unchanged: **build Clearside Guard**; Excursion Desk stays the backup.

---

## 9. Open questions

Ask Atlassian (Developer Community, tag codegeist-2026):
1. Does a Forge `rovo:agent` show in the Jira assignee picker on judge sites, or must the judge turn on the Studio "Work items" surface (beta)? (C11)
2. Do judge demo sites keep enough Rovo credits after extra-usage billing starts on Dec 3, 2026? (C4)
3. Teamwork Graph from an install-link app on a non-EAP site, and Preview-module bonus eligibility: threads 103827 and 103763 are unanswered (C8). Add +1s, or ask at the Nov 17 session.
4. Can the Preview `jira:workflowValidator` be added to a workflow by the app's setup page, or must the judge add it by hand? (C12)
5. Forge billing: if your card is declined, does Forge LLM stop on judges' installs? (UNVERIFIED, nothing found.) Clearside does not need Forge LLM, so this is low priority.

Settled in this pass:
- Install link: production only, with status "Sharing" (C2).
- `rovo:skill`: Preview and deployable to production, so usable in the submission (C1).
- Marketplace bonus: needs a second, unlicensed app ID for the install link (C3). Recommendation: enter Best Agents instead.

For you:
6. Recheck https://github.com/gifate/payment-guard weekly.
7. The Nov 17 session is hosted by Danny Thompson (C14); bring questions 1 and 4.
8. Decide whether payroll changes ship in v1 or only appear in the video.

---

## 10. Pages not verified in this pass (marks left in place)

| Claim | Page | Why not verified |
|---|---|---|
| IC3 2024 primary figures | FBI IC3 2024 report PDF | Not opened; figures VERIFIED via Nacha and Abnormal only |
| CDC toolkit and temp-monitoring page text | https://www.cdc.gov/vaccines/hcp/storage-handling/temp-monitoring.html | cdc.gov HTML refused plain curl; I did not retry with a spoofed browser identity. CDC claims rest on the CDC PDFs that did download |
| EU GDP English text | https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:52013XC1123(01) | Returns a script page. Section numbers checked in the Slovak Official Journal copy; English wording from gmp-compliance.org |
| USP <1079> and <1079.2> official text | USP-NF | Paywalled; Sensitech summary used |
| Insulin allowance | https://medical.lilly.com/us/products/answers/how-should-rezvoglar-insulin-glargine-aglr-be-stored-158493 | Bot check page |
| Duke, NIAID, UNC excursion SOPs | URLs in 8.1 | Returned HTML or 403 |
| Community thread bodies (1850435, 2011993, 3216372, HR templates) | URLs in 7 and 8.2 | Rendered by script; titles confirmed only |
| MHRA 2016 GDP deficiency data | URL in 8.1 | Not downloaded |
| ELPRO and Sensitech export formats | URLs in 8.4 | Snippets only |

---

## 11. Sources added for SPEC.md and THREAT-MODEL.md (2026-11-14)

| Claim | Finding | Source |
|---|---|---|
| BEC losses, latest year | 2025: **$3,046,598,558** from **24,768** complaints (2024: $2,770,151,146 / 21,442). VERIFIED from the FBI 2025 IC3 report PDF (mirror; the ic3.gov copy was not opened). | https://uploads.finsidersbrasil.com.br/2026/04/2025_IC3Report.pdf |
| IC3 Recovery Asset Team 2025 | 3,900 FFKC incidents, $1,163,919,846 attempted theft, $679,013,183 frozen, 58% success rate; "time is of the essence. Immediately, contact your financial institution and request a recall". VERIFIED (same PDF, p. 18). | same |
| FFKC thresholds | Current IC3 brochures say only "meets established thresholds"; no dollar or hour figures published. The "$50,000 / 72 hours" criteria are UNVERIFIED as current. VERIFIED that the brochures omit them. | https://www.ic3.gov/Outreach/Brochures/IC3-FFKC_International.pdf ; https://www.ic3.gov/Outreach/Brochures/IC3-FFKC_Domestic.pdf |
| AFP 2026 survey | "About three in four organizations (74%) were affected by business email compromise (BEC) in 2025"; 76% faced attempted or actual payments fraud. Released April 14, 2026. VERIFIED. | https://www.financialprofessionals.org/about/learn-more/press-releases/Details/over-75-percent-of-us-firms-experienced-payments-fraud-in-2025-while-ai-adoption-for-fraud-mitigation-lags |
| Why now: some AI-agent intrusions reach privileged access in hours (added 2026-11-16) | Attackers now use AI agents, and some of their intrusions reached privileged access in under three hours; once inside an AP mailbox or Jira account, a payee change is the cash-out, and Safi is built so that a compromised mailbox, account or agent still can't change a payee's verified account or release a payment run on its own. **Evidence:** FBI FLASH-20261113-001, 13 November 2026, TLP:CLEAR, "Threat Overview of ARTEX Autonomous Penetration Testing Framework": "some intrusions progressing from initial targeting to privileged access in under three hours"; targets include "financial services". VERIFIED from the ic3.gov PDF (text extracted 2026-11-16). The three-hour claim cites Microsoft Threat Intelligence (FLASH footnote 2). Corroborated by Check Point Research, "Inside ARTEX: How Autonomous AI Agents Are Being Used in Real-World Cyberattacks", 5 November 2026 (VERIFIED: title and date), also cited as FLASH source 9; SOCRadar coverage seen in search results only (UNVERIFIED). Safi does not detect or stop ARTEX or any network intrusion. | https://www.ic3.gov/CSA/2026/261113.pdf ; https://blog.checkpoint.com/research/inside-artex-how-autonomous-ai-agents-are-being-used-in-real-world-cyberattacks |
| FinCEN BEC advisory | FIN-2019-A005: spoofed domains, fraudulent vendor invoices, foreign intermediaries. VERIFIED. | https://www.fincen.gov/sites/default/files/advisory/2019-07-16/Updated%20BEC%20Advisory%20FINAL%20508.pdf |
| Payroll diversion | FBI PSA: login phishing, then alert-suppression rules on the employee's mailbox. VERIFIED. | https://ic3.gov/PSA/2018/PSA180918 |
| Deepfake | Arup, $25 million, deepfake CFO on a video call. VERIFIED (CNN syndicated). | https://abc17news.com/money/cnn-business-consumer/2024/05/16/british-engineering-giant-arup-revealed-as-25-million-deepfake-scam-victim/ |
| OWASP Agentic 2026 IDs | ASI01 Agent Goal Hijack to ASI10 Rogue Agents. VERIFIED on the Giskard summary only. | https://www.giskard.ai/knowledge/owasp-top-10-for-agentic-application-2026 |
| MCP shadowing and rug pull | Definitions. VERIFIED. | https://invariantlabs.ai/blog/mcp-security-notification |
| Forge modules for the spec | issue panel (Jira and JSM), global page (one per app), scheduled trigger intervals, trigger delay up to 3 minutes, action verbs and accountId in context, validator lambda contract, MCP external client steps, KVS `storage:app`, storage retained 28 days after uninstall, JSM Create request type (Experimental). VERIFIED. | SPEC.md section 6 |

---

## 12. Feasibility test: "Principal" (separation of duties when AI agents do the work)

Idea: every actor in Jira and Bitbucket resolves to an accountable human. A transition or merge is blocked when the same human is on both sides, or when no human approved. Agents never count as approvers. Feasibility test only, no code. Checked 2026-11-14 with plain `curl` on the docs, plus web search; claims are VERIFIED where the downloaded page says it.

### 12.1 Can a Forge app tell agent actions from human ones?

| Signal | What the docs say | Can Forge read it? | Source |
|---|---|---|---|
| Jira user `accountType` | Values: `atlassian` (regular account), `app` ("system account used for Connect applications and OAuth to represent external systems"), `customer` (JSM). VERIFIED. | Yes, via the Jira users REST API (`read:jira-user`) | https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-users/ |
| Jira user `appType` | "The app type of the user account when accountType is 'app'": `service` (Service Account), **`agent` (Rovo Agent Account)**, `unknown`. VERIFIED. | Yes, same API. This is the cleanest agent signal found. | same |
| Jira changelog author | Changelog endpoints exist (`Get changelogs`, `Bulk fetch changelogs`), and entries carry an author user object (VERIFIED that the endpoints exist; that the author object includes `accountType` / `appType` is my reading of the shared user schema, UNVERIFIED). | Yes (`read:jira-work`) | https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/ |
| Jira event actor | Forge Jira events carry `atlassianId`: "The ID of the user that has caused the event". VERIFIED. | Yes, in `trigger` payloads | https://developer.atlassian.com/platform/forge/events-reference/jira/ |
| **Invoking human for Rovo agents in Jira** | "only the person who adds the agent as an assignee, or transitions a work item that triggers an agent, can interact with the agent directly". VERIFIED. So the invoking human is the user who assigned the agent or made the triggering transition. | Partly: the assignee change or transition is in the changelog and events with its author. Linking each later agent write back to that assignment is inference, not a platform field (UNVERIFIED). | https://support.atlassian.com/jira-software-cloud/docs/collaborate-on-work-items-with-ai-agents/ |
| **Invoking human for Forge Rovo actions** | "The context contains the user's accountId." VERIFIED. | Yes, exactly, inside your own app's actions. Not for other vendors' agents. | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/ |
| **Remote agents (`rovo:agentConnector`)** | A remote agent "works with the user who assigned them work". It gets an `appUserToken`: "Requests made using this token will be attributed to the user in audit logs and the UI." Adding a connector makes the agent connector user, not the app system user, mentionable. VERIFIED. | **Blind spot.** A remote agent's writes made with `appUserToken` show up as the human. A Forge app reading the changelog cannot tell them apart from the human's own edits. | https://developer.atlassian.com/platform/forge/remote-agents-in-jira/ ; https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent-connector/ |
| Rovo Dev PR authorship in Bitbucket | Rovo Dev code review credits are "charged to the pull request author's allocation" and only the PR author can trigger a review (search snippets of Atlassian support and a Jira feature request). Whether a PR **written** by Rovo Dev is authored by a bot account or the user: **not found**. | UNVERIFIED | https://support.atlassian.com/rovo/docs/trigger-a-code-review/ ; https://jira.atlassian.com/browse/BCLOUD-24271 |
| Third-party coding agents assigned in Jira (for example GitHub Copilot coding agent) | Jira lets you assign work to "third-party agents like the GitHub Copilot coding agent" (VERIFIED). How their writes are attributed: not found. | UNVERIFIED | https://jira.launchnotes.io/announcements/put-ai-teammates-to-work-right-inside-jira |

Answer: **partly.** Agents that write with their own account are detectable (`accountType: app`, `appType: agent`). Your own Forge actions know the invoking human exactly. But a remote agent writing with `appUserToken` is recorded as the human, so "same human on both sides" cannot be told apart from "agent acting for that human". The rule still holds: **treat agent-on-behalf-of-X as X**. That is exactly what SoD needs, but it means you cannot prove *whether* an agent was involved.

### 12.2 Enforcement hooks

| Hook | Status | Can block? | Identity available at the hook | Source |
|---|---|---|---|---|
| `jira:workflowValidator` | **Preview**, company-managed projects | Yes: lambda returns `result: false` + `errorMessage` | Payload has issue key, transition, modified fields; the acting user is not listed in the lambda payload shown in the docs (UNVERIFIED whether available); Jira-expression validators get a `user` variable (VERIFIED) | https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/ |
| `jira:workflowCondition` | **Preview** (page updated Oct 26, 2026) | Hides the transition | Not checked in detail | https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-condition/ |
| `bitbucket:mergeCheck` | Available (page updated Jan 13, 2026; no Preview label seen). A workspace admin must enable custom merge checks; a check blocks only if set to **Required**. Triggers: `on-code-pushed`, `on-reviewer-status-changed`, `on-merge`. VERIFIED. | Yes, if Required. Blocking a merge on failed checks needs **Bitbucket Premium** ("Enforce merge checks" is a Premium merge check). VERIFIED. | **The payload has only workspace, repository, pull request id, trigger and merge properties. It does not say who is merging.** VERIFIED. PR author and approvals would come from Bitbucket REST (UNVERIFIED in this pass). | https://developer.atlassian.com/platform/forge/manifest-reference/modules/bitbucket-merge-check/ ; https://support.atlassian.com/bitbucket-cloud/docs/suggest-or-require-checks-before-a-merge/ |
| Bitbucket native | Self-approval never counts toward minimum approvals, but there is no native way to stop an author self-merging (community answers, snippets) | Partly | n/a | https://community.atlassian.com/forums/Bitbucket-questions/Inquiry-about-Preventing-Self-Merge-for-Authors/qaq-p/2926530 (UNVERIFIED) |
| JSM approvals | Native; not re-checked in this pass | Approval step, not an SoD engine | UNVERIFIED | n/a |

Answer: Jira enforcement is feasible (Preview validator). Bitbucket enforcement is **partial**: it needs a Premium workspace, an admin to set the check to Required, and a REST lookup for author and approvers, because the merging user is not in the payload.

### 12.3 Evidence of the problem

- **SOX ITGC change management:** practitioner guidance says "The individual who develops a code change should not be the same person who promotes it to production", and auditors ask whether "the developer or person who made the change in the software also promote[d] the change" (search snippets of secondary sources; PCAOB AS 2201 primary text not opened). https://open-exam-prep.com/study-guides/cpa-isc/ch-3-itgc-sdlc-application-controls/change-management ; https://esj.com/articles/2007/02/06/seven-strategies-for-compliance-change-management.aspx (UNVERIFIED)
- **AI agents and SoD, 2026 commentary (snippets; the PwC page did not render with curl):**
  - PwC (July 2026): SoD conflicts surface "when tasks are viewed collectively, across platforms and agents", and the agent orchestration layer should be in scope for ITGC and SOX testing. https://www.pwc.com/us/en/services/consulting/cybersecurity-data-tech-risk/library/agentic-ai-controls-across-platforms.html (UNVERIFIED)
  - Uniqus (Sept 2026): controls should govern the end-to-end workflow, not the AI tool. https://uniqus.com/wp-content/uploads/2026/09/Controlling-the-Agentic-Finance-Function.pdf (UNVERIFIED)
  - FloQast (Feb 2026): classic two-human SoD does not map cleanly onto AI. https://www.floqast.com/blog/7-biggest-sox-compliance-risks-of-using-ai-in-accounting-and-what-to-do-about-them (UNVERIFIED)

The problem is real and current, but the primary-source evidence (PCAOB, the Big Four documents themselves) was not verified here.

### 12.4 Competition

| Where | Entries | Notes | Source |
|---|---|---|---|
| Marketplace (Jira) | **Approval Flow: Required Sign-Offs for Jira** (1 install; "separation of duties, audit trail"), **Quorum: Multi-Level Approval Workflows** (5 installs), **Approval Gate for Jira** (validator that blocks the transition), **Workflow Guardrails for Jira** (no installs) | Human SoD exists already; none of them mentions agents (VERIFIED on the listings) | https://marketplace.atlassian.com/apps/1065963381 ; https://marketplace.atlassian.com/apps/151849546/quorum-approvals-for-jira ; https://marketplace.atlassian.com/apps/21996072/approval-gate-for-jira ; https://marketplace.atlassian.com/apps/1739185710/workflow-guardrails-for-jira |
| Marketplace (Bitbucket) | Workzone for Bitbucket Cloud enforces review patterns (snippet) | | UNVERIFIED |
| 2026 Codegeist repos | **agent-change-gate** ("Context-aware approval gate for AI agents (Rovo, MCP) that write to Jira"), **Warden** ("A policy firewall for Rovo agents in Jira. The model proposes, plain code decides"), **ticket-conductor-safety** (gated, undoable agent writes), **Permis** (permit register for code agents), **Merge Policy Gate**, **Merge avec contexte**, **Delegable ou pas**, **Chantiers en collision** | The agent-governance lane (section 3) already has about 10 entries in Software Teams | https://github.com/mubudot/agent-change-gate ; https://github.com/MuhammadNabiyev/warden ; https://github.com/LeoLin990405/ticket-conductor-safety ; https://github.com/Tradoooo/permis-forge ; https://github.com/vigohan95/merge-policy-gate |

No entry found frames it as "resolve every actor to an accountable human and enforce SoD across Jira and Bitbucket", but agent-change-gate and Warden are close neighbours.

### 12.5 Verdict

**Partly feasible.**
- Jira: feasible. `appType: agent` identifies agent accounts, your own actions know the invoking human, and the validator can block.
- Bitbucket: partial. It needs Premium, a Required check and REST lookups, and the merging user is not in the payload.
- Remote agents with `appUserToken` are indistinguishable from the human. Rovo Dev authorship is unverified.

Best category: **Apps for Software Teams**, the most crowded category, in the agent-governance lane with about 10 public entries.

| Criterion | Clearside Guard | Principal (standalone) | Clearside + reusable SoD engine (hybrid) |
|---|---|---|---|
| Technological Implementation | 4 | 4 (Jira + Bitbucket + identity resolution, but Bitbucket half is Premium-gated) | 5 (Clearside plus an actor-resolution engine using `appType` and action context, reused by every gate) |
| Design | 5 | 3 (abstract governance UI; partial Bitbucket story) | 5 |
| Potential Impact | 5 | 4 (SOX ITGC is real; commentary is current) | 5 |
| Innovation | 3 | 3 (crowded lane; human-SoD apps already on Marketplace) | 4 ("agent on behalf of X counts as X", enforced in code, as a reusable rovo:skill / action) |
| Presentation | 5 | 3 (no money moving; harder to make vivid) | 4 (must not dilute the AP story in 3 minutes) |
| **Total /25** | **22** | **17** | **23** |
| Gate theme | 5 | 5 | 5 |
| Attribution theme | 5 | 4 (blind spot on `appUserToken` agents) | 5 |

Recommendation: **don't build Principal as a separate entry.** Fold its strongest idea into Clearside Guard as the hybrid:
- an actor-resolution module (human, agent via `appType: agent`, or agent-on-behalf-of-X via action context) that every Clearside gate uses;
- exposed as a reusable `rovo:skill` plus read-only actions, which also strengthens the Best Agents write-up;
- Bitbucket left out.

This matches the confused-deputy rule already planned for the spec ("agent on behalf of <user> inherits that user's role").
