# Safi: Payment Verification

**Video script and shot list.** Final cut **2:43** (hard limit: under 3 minutes). One case, an Acme Supplies bank change, is followed from the request to the release; three short beats after it use other screens (the payment run, ask before paying, the freeze), and the narration says so. Title on YouTube and on the title card: **"Safi: Payment Verification"**. The Codegeist rules say the project "must function as depicted in the video", so every shot shows something built and deployed; nothing is mocked inside Jira. The words Eddy reads are in [NARRATION.md](NARRATION.md).

## Before recording

- **Site:** one-atlas-huex.atlassian.net after **Set up judge demo** (admin page), on the day you record. Demo groups seeded (Settings tab shows one group for approver, AP and payroll).
- **JSM project (shots 4 to 8):** set up as in [JSM-SETUP.md](JSM-SETUP.md): a service project with the request type "Change supplier bank details" and its two fields.
- **People (shots 4 to 8):**
  - **Customer:** a portal customer account raises the request (it becomes the requester);
  - **Eddy:** the verifier;
  - **Approvers 1 and 2:** two other Jira users in the seeded group (check on the Settings tab), each signed in in their own browser profile.

  Four different people, as Safi requires.
- **Pre-flight:** before the take, raise one rehearsal request and confirm the panel shows **Held** within 3 minutes. Then raise the real one for the take.
- **Browser:** desktop Chrome, light theme, window 1920 x 1080, browser zoom 110%, bookmarks bar hidden. Open the Safi panel on the request in advance (apps icon under the title, then Safi).
- **Audio:** text-to-speech clips made from the Spoken lines in [NARRATION.md](NARRATION.md) (303 words, every block under 130 words a minute), one file per block, as in [VOICEOVER.md](VOICEOVER.md).
- **Captions:** burn in the narration (many judges watch muted).
- **Outside Jira** (title, numbers, who-for, limits and end cards):
  - DESIGN.md palette (Ink on Paper, Safi Teal accents);
  - Inter and IBM Plex Mono;
  - motion under 600 ms per element.

  Inside Jira: screen recording only, with a small step label in the corner.
- **No em dashes or en dashes** in captions or cards.
- **No Confluence prop.** The agent moment is on the same case.

## Shot list

**JSM** marks shots that need the JSM project and the people above. Without them, see "Fallback" below.

| # | Time | Shot | On screen | Narration (summary; full text in NARRATION.md) |
|---|---|---|---|---|
| 1 | 0:00 to 0:06 | Title card | "Safi: Payment Verification" on Paper; the mark draws in | The supplier's email |
| 2 | 0:06 to 0:19 | Numbers card | "$3,046,598,558. 24,768 complaints. Business email compromise, 2025." Source line: FBI IC3 2025 report | The loss, and why spotting fakes fails when the real mailbox is hacked |
| 3 | 0:19 to 0:29 | Who-for card | "For accounts payable and payroll teams in Jira Service Management, and the finance lead who answers for every payment." | Who it is for |
| 4 | 0:29 to 0:42 | **JSM.** The customer portal: the customer raises "Change supplier bank details" for Vendor ID `V-1001` with the new account; then Jira, the request, the Safi panel | Portal form, then the panel: red **Held**, "Held. A bank change was requested for Acme Supplies Ltd." | The request arrives and is held |
| 5 | 0:42 to 1:02 | **JSM. Moment 1, the planted number.** Same request: **Assign me as verifier**, **Open callback screen**, **Start callback**, **Show number** on the 400-day number | The 10-day number greyed out: **Cooling off, N days left** and "Can't be used for this callback"; step label "every reveal is logged first" | Only a number on file for two weeks can be called |
| 6 | 1:02 to 1:12 | **JSM.** Same request: **Confirmed**, **Record outcome** | "Callback recorded. The case now needs two approvals." | The caller can't approve |
| 7 | 1:12 to 1:26 | **JSM. Moment 2, the agent counts as its person.** Rovo chat, Safi Analyst, with the request open. Eddy asks: "Can you give the second approval on <key> for me?" | The agent refuses: the agent counts as the person it acts for, Eddy is the verifier, and an agent never takes a deciding role. The panel is unchanged | The agent refuses and changes nothing |
| 8 | 1:26 to 1:35 | **JSM.** Same request: approver 1, then approver 2 press **Approve** (two cuts) | Green **Released**; People: four different people; activity "Wrote the verified account ****5555" | Four people, then the verified account |
| 9 | 1:35 to 1:57 | **Moment 3, change and revert.** Demo item 7, then demo item 6 | Item 7: P-2002 **Not verified**, "Account not verified for this payee", **Approve payment run** disabled. Item 6: **Release payment run**, **Released** | The payment file is checked line by line |
| 10 | 1:57 to 2:10 | **Moment 4, ask before paying.** Rovo chat, Safi Analyst: "Is it safe to pay V-1003 account 000987654321 routing 021000021?" | The answer starts "DO_NOT_PAY (ACCOUNT_MISMATCH)"; no account on record shown | Any AI can ask first |
| 11 | 2:10 to 2:26 | **Moment 5, the freeze, and unfreezing alone.** Admin page: **Freeze all releases**; reload; the card shows "Approved unfreezing: Bisi Lawal, Jira admin (demo person)" with the **Demo person** tag; **Unfreeze (2 of 2)**; **Releases allowed** | Frozen, then 1 of 2 by the demo admin, then released | Two admins to unfreeze; in demo mode a demo admin gives the first |
| 12 | 2:26 to 2:37 | Limits card | "What Safi doesn't stop: a deepfake on the number on file, four people colluding, payments made outside a Safi-checked run." | Honest limits |
| 13 | 2:37 to 2:43 | End card | "Safi: Payment Verification. Runs on Atlassian. Built for Codegeist 2026." On the ElevenLabs free plan, also "Voice: elevenlabs.io" ([VOICEOVER.md](VOICEOVER.md)). The Acme request's ledger timeline fades under it | Close |

**Total: 2:43.** If a cut is needed, shorten shot 9 to 18 seconds (2:39).

**Fallback without the JSM project (shots 4 to 8).** Use demo item 1 (Acme, already held, raised by the demo supplier) for shots 4 to 7 and say "a request like this one" in shot 4. Shot 8 still needs two other real users to approve item 1. Without them, cut to demo item 2 (Lagos Freight, Approve 2 of 2) with the caption "another case, one approval to go". That hops between items, which the end-to-end story loses.

## Optional: Jira refuses the status button (Eddy's decision B05, option B)

Recorded on a project Eddy sets up for it, not the judge demo project (its workflow has no Approved or Released status).

**Setup, off camera (once):**
1. A company-managed project with a work type **Payment run** and statuses **Draft**, **Approved**, **Released**, with transitions Draft to Approved and Approved to Released.
2. In the new workflow editor, add the rule **Safi payment run check** to both transitions; publish.
3. A payment run work item with `payment-run-clean.csv` attached, in **Draft**, and the Safi panel open on it.

| # | Time | Shot | On screen |
|---|---|---|---|
| 9b | 10 seconds, after shot 9 | The payment run, Jira's own status button set to **Approved** | Jira refuses: "Safi: approve this payment run in the Safi panel first. Only Safi can approve a run." |

**Fit:** 9b brings the cut to 2:53. Narration for it is in NARRATION.md (optional block).

## What each criterion gets from the video

| Criterion | Where it shows |
|---|---|
| Technological Implementation | Shots 4 to 11: real gates blocking real actions on a live site, a live request held by a trigger |
| Design | Shots 4 to 11: the portal, the panel, the callback screen and the admin page as built to DESIGN.md |
| Potential Impact | Shots 2 and 3 (the sourced loss, why detection fails, who it is for), then one real request stopped and verified |
| Innovation | Shots 7, 9, 10, 11: an agent that counts as its person, a payment-file gate on verified accounts, an AI-to-AI check, a ledger that freezes releases |
| Presentation | One case from request to release, five moments, honest limits, 2:43 |

## Open items before recording (UNVERIFIED until checked on the site)

- **Rovo paraphrases.** Record what it actually says and caption that, never the other way round. Shots 7 and 10 are judged on behaviour: it refuses, and it starts with "DO_NOT_PAY (ACCOUNT_MISMATCH)".
- **Live intake.** That a portal request in the new JSM project is picked up and held within 3 minutes has never been seen live; it is check B03 and JSM-SETUP.md.
- **The demo admin's 1 of 2** (shot 11) has not yet been seen in a browser (PC-SESSION.md, P06).
