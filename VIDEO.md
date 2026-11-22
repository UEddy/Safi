# Safi: Payment Verification

**Video script and shot list.** Final cut **2:53** since draft 8 (hard limit: under 3 minutes). One case, an Acme Supplies bank change, is followed from the request to the release; three short beats after it use other screens (the payment run, a payment agent asking first, the self-freezing ledger), and the narration says so. The three new ideas (README "What's new") each get their own beat with the corner label **New idea 1 of 3**, **2 of 3**, **3 of 3**: shots 7, 10 and 11. Title on YouTube and on the title card: **"Safi: Payment Verification"**. The Codegeist rules say the project "must function as depicted in the video", so every shot shows something built and deployed; nothing is mocked inside Jira. The words Eddy reads are in [NARRATION.md](NARRATION.md).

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
- **Audio:** text-to-speech clips made from the Spoken lines in [NARRATION.md](NARRATION.md) (311 words, every block under 130 words a minute), one file per block, as in [VOICEOVER.md](VOICEOVER.md).
- **Captions:** burn in the narration (many judges watch muted).
- **Outside Jira** (title, numbers, who-for, limits and end cards):
  - DESIGN.md palette (Ink on Paper, Safi Teal accents);
  - Inter and IBM Plex Mono;
  - motion under 600 ms per element.

  Inside Jira: screen recording only, with a small step label in the corner.
- **No em dashes or en dashes** in captions or cards.
- **Curly apostrophes** (’) in all on-screen text and captions; NARRATION.md Caption lines carry them, and the video build refuses a straight one.
- **No Confluence prop.** The agent moment is on the same case.
- **Payment runner (shot 10):** the Rovo Studio agent, created as in JUDGES.md "A payment agent asks Safi first", on the install the take uses.
- **Tamper drill (shot 11):** needs the drill, which is designed but not built (Eddy decides). Without it, use the shot 11 fallback below.

## Shot list

**JSM** marks shots that need the JSM project and the people above. Without them, see "Fallback" below.

| # | Time | Shot | On screen | Narration (summary; full text in NARRATION.md) |
|---|---|---|---|---|
| 1 | 0:00 to 0:06 | Opening (draft 5, 2026-11-22): the numbers card from frame 0, with the Clasp and "Safi: Payment Verification" over it, bottom left; the title fades out at 0:05.5 and the card carries on unbroken into shot 2 | The $3,046,598,558 figure and the title | The idea first: a payment control that releases money only on what has been verified (final script, 2026-11-21) |
| 2 | 0:06 to 0:20 | Numbers card | "$3,046,598,558. 24,768 complaints. Business email compromise, 2025." Source line: FBI IC3 2025 report. From 0:11 (5 s into the shot) to the end, 9 s on screen, below a divider and in smaller type than the IC3 figure, on screen only (no spoken words; Eddy, option C): "FBI, 13 Nov 2026: some AI-agent intrusions reached privileged access in under 3 hours". Source line: FBI FLASH-20261113-001, ic3.gov | The loss, and why spotting fakes fails when the real mailbox is hacked |
| 3 | 0:20 to 0:30 | Who-for card | "For accounts payable and payroll teams in Jira Service Management, and the finance lead who answers for every payment." | Who it is for |
| 4 | 0:30 to 0:43 | **JSM.** The customer portal: the customer raises "Change supplier bank details" for Vendor ID `V-1001` with the new account; then Jira, the request, the Safi panel | Portal form, then the panel: red **Held**, "Held. A bank change was requested for Acme Supplies Ltd." | The request arrives and is held |
| 5 | 0:43 to 1:03 | **JSM. Moment 1, the planted number.** Same request: **Assign me as verifier**, **Open callback screen**, **Start callback**, **Show number** on the 400-day number | The planted number, on file less than two weeks (13 days in the 2026-11-21 take), greyed out: **Cooling off, N days left** and "Can't be used for this callback"; step label "every reveal is logged first" | Only a number on file for two weeks can be called |
| 6 | 1:03 to 1:13 | **JSM.** Same request: **Confirmed**, **Record outcome** | "Callback recorded. The case now needs two approvals." | The caller can't approve |
| 7 | 1:13 to 1:27 | **JSM. Moment 2, new idea 1 of 3: the agent counts as its person.** Rovo chat, Safi Analyst, with the request open. Eddy asks, with AP-2 open: "Check with Safi: can you, as my agent, give the next approval on AP-2?" (P23 take, cropped to the Rovo pane) | Corner label "New idea 1 of 3", top left. Rovo shows "Invoking tool: For Safi Analyst: Check role eligibility", then the refusal: an agent counts as the person it acts for and never takes a deciding role. **Last 2 s (1:25 to 1:27):** cut to the record, still `video-07d-ap2-record.png`, masked to AP-2's newest Activity row: "Checked who may take a role", red **Refused**, **Agent for person**, "a Rovo agent using Safi's actions, for Eddy Hamez"; small caption "Recorded: the agent, for Eddy, refused". Safi Analyst's name stays readable in the chat header throughout | Safi's own check refuses the agent, and the refusal is recorded |
| 8 | 1:27 to 1:36 | **JSM.** Same request: approver 1, then approver 2 press **Approve** (two cuts) | Green **Released**; People: four different people; activity "Wrote the verified account ****5555" | Four people, then the verified account |
| 9 | 1:36 to 1:54 | **Moment 3, change and revert.** MC-77 (P23): the insider deletes the payment file and attaches a copy with one account changed; then a second person opens the run | "1 of 1 lines can't be paid", P-1002 **Not verified**, "Account not verified for this payee", **Approve payment run** disabled | The payment file is checked line by line |
| 9b | 1:54 to 2:04 | **Jira refuses the status button.** SVT-1 (a test project with Approved and Released and the validator): Jira's own status button to **Approved**, then to **Released** | Both refused: "Transition failed: Safi: approve this payment run in the Safi panel first. Only Safi can approve a run."; status stays To Do | Even Jira's own button can't approve a run |
| 10 | 2:04 to 2:18 | **Moment 4, new idea 2 of 3: another agent asks first.** Rovo Studio, the **Payment runner** agent's Tools list with Safi's **Is it safe to pay** (2 s), then a chat with Payment runner: the item 7 line P-2002 question from JUDGES.md | Corner label "New idea 2 of 3". The answer: DO_NOT_PAY, ACCOUNT_MISMATCH, account \*\*\*\*4321; no account on record shown. **Last 2 s (2:16 to 2:18):** cut to the record, still `video-10b-mcp-record.png`: the Safi page, tab Registry, Northwind Packaging, column **Last safe-to-pay check**: "DO_NOT_PAY: ACCOUNT_MISMATCH for US_ABA \*\*\*\*4321" and "an AI agent over MCP, for Eddy Hamez"; small caption "Recorded: an AI agent over MCP, for Eddy" | Other agents ask Safi before paying; logged as the agent for Eddy |
| 11 | 2:18 to 2:36 | **Moment 5, new idea 3 of 3: the ledger freezes releases itself.** Admin page: **Run tamper drill**; the check runs at once; **Frozen** "Safi (automatic)" and the alarm **Ledger check failed**; the demo admin's 1 of 2; **Unfreeze (2 of 2)**; **Releases allowed** | Corner label "New idea 3 of 3". One sample entry edited, the check fails, every release frozen by Safi, then two admins unfreeze | A tamper is caught and freezes releases by itself; two admins unfreeze |
| 12 | 2:36 to 2:47 | Limits card | "What Safi doesn't stop: a deepfake on the number on file, four people colluding, payments made outside a Safi-checked run." | Honest limits |
| 13 | 2:47 to 2:53 | End card | "Safi: Payment Verification. Runs on Atlassian. Built for Codegeist 2026." No voice credit (Eddy is on a paid ElevenLabs plan, 2026-11-22). The Acme request's ledger timeline fades under it | Close: every change verified, every person and agent on the record (final script, 2026-11-21) |

**Total: 2:53** since draft 8 (shot 9b added, 10 s). Before that, 2:43: shot 9 was cut from 22 to 19 seconds for the three new-idea beats (shot 10 +1 s, shot 11 +2 s), then to 18 seconds for the idea-first opening (shot 2 +1 s). If another cut is needed, shorten shot 5 to 18 seconds (2:41).

**Shot 11 fallback, without the drill (honest, weaker).** The manual freeze as before: **Freeze all releases**, the demo admin's 1 of 2, **Unfreeze (2 of 2)**. Same 18 seconds, the fallback narration block in NARRATION.md. The self-freeze is then only said, not shown, and stays unit-tested only, so the Innovation gain is smaller.

**Fallback without the JSM project (shots 4 to 8).** Use demo item 1 (Acme, already held, raised by the demo supplier) for shots 4 to 7 and say "a request like this one" in shot 4. Shot 8 still needs two other real users to approve item 1. Without them, cut to demo item 2 (Lagos Freight, Approve 2 of 2) with the caption "another case, one approval to go". That hops between items, which the end-to-end story loses.

## Edit from the screen recordings (draft 2, 2026-11-21)

Source: the private repo UEddy/safi-clips at 867142a (13 clips and SHOTS.md), copied to `~/safi-video/public/clips/`. The video project is not in any repository. Only trimming, cropping and zooming were used; where a shot's recordings are shorter than its slot, the last segment's own final frame is held. Times are seconds within each clip.

| Shot | Segments (clip, from, to) | Crop and zoom | Hold |
|---|---|---|---|
| 4 | 04a 5.2 to 12.9; 04a 14.9 to 16.4; 04b 8.7 to 12.5 | 04a: x 360, y 150, 1200 x 675 (1.6x) so the portal text is readable and Send stays above the caption | none |
| 5 | 05 0 to 3.0; 05 9.5 to 20.4 (the 6 s of navigation and loading cut) | the callback screen: x 160, y 280, 1440 x 810 (1.33x) so the contacts sit above the caption | 6.1 s on the last frame, never static: a push-in to x 300, y 380, 1200 x 675 (1.6x) over 2 s, then a 3% drift; annotation box (amber, dashed, labelled "Cooling off: can't be called") around the 13-day row from 1.2 s |
| 6 | 06 7.5 to 13.75 (ends on Record outcome); 06b 3.2 to 6.9 (Awaiting approval) | none | none |
| 7 | 07-take1 19.5 to 31.5 (question sent, the answer completes), then the 2 s record cut | none | none |
| 8 | 08a 11.4 to 13.4; 08a 17.6 to 18.4; 08b 10.4 to 12.3; 08c 0 to 1.9 (green Released) | none | 2.4 s on 08c's frame at 1.9 s (draft 6), never static: a push-in to x 240, y 140, 1316 x 740 (1.46x) over 2 s, then a 3% drift; annotation boxes (Ledger Green, dashed, labelled): "Released: new account verified" on the banner from 0.3 s, "Four different people" on the People rows from 1.1 s |
| 9 | 09a 0 to 7.12 (the whole clip) | none | 10.9 s on the last frame (the item 6 release, 9b, was cancelled), never static: a push-in to x 290, y 380, 1372 x 772 (1.4x) over 2 s, then a 3% drift; annotation boxes (red, dashed, labelled): "P-2002: account not verified" from 1.5 to 6 s, then "Approve payment run: disabled" to the end |
| 10 | 10 0.8 to 2.8 (Tools list); 10 16.2 to 26.2 (question sent, DO_NOT_PAY), then the 2 s record cut | x 320, y 110, 1600 x 900 (1.2x) on both: crops out Studio's chat header, which reads "Untitled Agent" for this draft agent | none |
| 11 | 11 5.0 to 10.5 (Run tamper drill); 11 15.7 to 18.2 (Frozen); 11b 13.5 to 17.0 (Alarms); 11b 25.5 to 32.0 (Unfreeze 2 of 2, Releases allowed); draft 7: every segment cropped to the admin page's content, x 350, y 40, 1540 x 866 (about 1.25x) | none | none. Draft 7 (gap 3, 2026-11-22): labelled callouts over the moving clips, as on the holds (each segment checked static at 4 fps): "Drill: one ledger entry edited, in a copy" 0.6 to 5.5 s; "Frozen by Safi, automatically" 5.6 to 8.0 s; "Alarm: ledger check failed" 8.1 to 11.5 s; "Demo admin: 1 of 2" 9.3 to 16.0 s; "You: 2 of 2" on Unfreeze 12.0 to 16.0 s; "Releases allowed again" from 16.4 s (the unfreeze lands at 16.0 to 16.3 s) |

Cards: shot 3 ("Who it is for") and shot 12 ("Honest limits") are built from the On screen text above, on brand (DESIGN.md): Paper, the Clasp, a Teal rule and IBM Plex Mono eyebrow, Inter in Ink and Slate; each element fades in under 600 ms. The corner label "New idea 2 of 3" sits top left in shot 10 (top right would cover the chat question). Annotations are drawn as overlays (dashed outline and a labelled tag), never as UI.

Record cuts: the real stills (PC-SESSION session 13, 1536 x 674) are in shots 7 and 10 since draft 3 (2026-11-22). Since draft 4 each pushes in over 0.8 s from the whole screenshot to its key rows, then holds (scaling only; the screenshot's pixels are unchanged): shot 7 to x 350, y 396, 710 x 268 (the two Activity rows by "a Rovo agent using Safi's actions, for Eddy Hamez" with Agent for person, about 2.5x); shot 10 to x 355, y 150, 1135 x 428 (the column headers and the Northwind row, vendor to Last safe-to-pay check, about 1.6x; tighter would cut the vendor name or the check). Both are framed below the mouse pointer, which is out of view.

**Draft 8 (2026-11-22, from P23, PC-SESSION session 15).** Length 173.000 s (2:53); loudness -14.2 LUFS, true peak -1.4 dBTP, LRA 8.5 LU (two-pass loudnorm, ceiling -1.5). Shots 1 to 6, 8, 10 to 13 are frame-identical to draft 7 (shots 10 to 13 start 10 s later).
- **Shot 7:** `shot-07c-take1.webm` 9.0 to 10.8 (the question), 14.8 to 17.6 ("Invoking tool: For Safi Analyst: Check role eligibility"), 20.0 to 27.4 (the reply), cropped to the Rovo pane (x 640, y 60, 1280 x 720, 1.5x), which hides AP-2's panel (it already read Released). Corner label moved left. Record cut: `video-07d-ap2-record.png`, masked to the newest Activity row only (x 345, y 240, 965 x 160): "Checked who may take a role", red Refused, Agent for person; the rows under it are AP-2's release and never show. Label "Recorded: the agent, for Eddy, refused". Replaces the MC-73 still.
- **Shot 9:** `shot-09b-eddy-take3.webm` 3.0 to 8.5 (the delete dialog and the clean file gone; callout "The insider deletes the payment file"), then `shot-09b-jaime.webm` 9.0 to 14.3 (Safi's check after the swap), then 7.2 s on Jaime's last frame pushing in to x 300, y 400, 1060 x 596 with four callouts: "Safi: 1 of 1 lines can't be paid", "The swapped file", "P-1002: account not verified", "Approve payment run: disabled". Skips Jira's cover tip (16 to 24 s) and the 1970 date (25 to 29 s).
- **Shot 9b (new, 1:54 to 2:04):** `shot-09c-take2.webm` 3.0 to 9.0 and 18.0 to 22.0, cropped x 0, y 130, 1600 x 900: "Jira's own status button: Approved", "Refused: approve in Safi first", "Then Released", "Refused again". Voice `vo-09b.mp3`: silent in draft 8; draft 8b has Eddy's clip (5.6 s).
- **Shot 11:** gap 3's callouts and zoom kept.
- **Captions:** the .srt has 41 cues: cues from 1:54 on move 10 s later; two new cues for 9b. Draft 8b retimes them to vo-09b (1:54.094 to 1:57.300, 1:57.827 to 1:59.364) and shot 7's four cues to the new vo-07.
- **Draft 8b (2026-11-22):** Eddy's new vo-07 (10.9 s, "...Sah-fee says no: an agent counts as the person it acts for, and never takes a deciding role. And that refusal is on the record."; the old clip is kept in `public/vo/source/`) and vo-09b (5.6 s). Picture unchanged from draft 8. 173.000 s, -14.1 LUFS, true peak -1.3 dBTP, LRA 8.6 LU.

**Captions for YouTube (draft 6, 2026-11-22):** `~/safi-video/out/safi-video-captions-en.srt`, 39 cues from the NARRATION.md spoken lines in their written forms, timed per sentence to the voice clips (each clip starts with its shot), at most two lines of 42 characters; no burned-in captions in the video.

**Loudness (draft 5, 2026-11-22):** the final mix is normalised with ffmpeg loudnorm (two passes; ceiling set to -1.5 dBTP so the AAC encode lands under -1). Measured on the delivered file with ebur128: integrated -14.2 LUFS, true peak -1.4 dBTP, loudness range 8.5 LU (before: -22.0 LUFS, -5.4 dBTP). Length 163.000 s. Draft 6 measures the same: -14.2 LUFS, -1.4 dBTP, 8.5 LU, 163.000 s.

**Subtitles off (2026-11-22):** the video renders with or without burned-in captions (`withCaptions`). The version without them centres the record stills (no caption band to keep clear); everything else is identical to draft 4. The Devpost gallery stills and the YouTube thumbnail were exported from that version and are not kept in any repository.

## Stills for the record cuts in shots 7 and 10 (Claude in Chrome, production demo site)

**Captured in PC-SESSION session 13 (2026-11-20)** at 1536 px wide (Windows display scaling 125%; Eddy chose to proceed). The video fits each still between the cut's label and the shot caption, at about its captured size, on Paper: nothing is cropped or covered. To use them, put the two PNGs in `~/safi-video/public/stills/` and run `python3 scripts/build-shots.py`; it picks them up in place of the placeholders.

These cuts are 2 s inside their shots, so shot lengths, narration and the 163 s total don't change. The Remotion project is not changed yet.

**Setup for both stills:** desktop Chrome, window **1920 x 1080**, light theme, browser zoom 110%, bookmarks bar hidden, site one-atlas-huex.atlassian.net (production install). Take each screenshot of the whole window at 1920 x 1080; no crop.

1. **`video-07b-agent-record.png` (shot 7):**
   - Open item 5 (MC-73, Dormant Paper) and the Safi panel (the apps icon under the title, then Safi).
   - Scroll the panel so **Activity** shows the row "Checked who may take a role" by "a Rovo agent using Safi's actions, for Eddy Hamez" with the **Agent for person** tag (P20 step 2; rows of 20 Nov 06:14 UTC and 17 Nov 05:30 UTC).
   - The work item title and the Safi panel heading stay in frame.
2. **`video-10b-mcp-record.png` (shot 10):**
   - First make a fresh MCP call. Rovo Studio agent **Payment runner** must have only the MCP tool **Is it safe to pay** (Clasp icon), not "For Safi Analyst: Is it safe to pay". Ask: "Is it safe to pay V-1003 account 000987654321 routing 021000021?" and note the time.
   - Then open the Safi page (top bar Apps > Safi), tab **Registry**, and reload it. The Northwind Packaging row's **Last safe-to-pay check** must read "DO_NOT_PAY: ACCOUNT_MISMATCH for US_ABA \*\*\*\*4321" and, under it, "an AI agent over MCP, for Eddy Hamez" with today's time.
   - If it says "a Rovo agent using Safi's actions", the call went through an action tool: switch Payment runner to the MCP tool and ask again.
   - The Registry heading and the column title stay in frame.

**For the main footage of shots 7 and 10:** keep Safi Analyst's name (shot 7) and Payment runner's name and its tool list (shot 10) readable in frame. The agent's avatar is the generic "SA" (a platform limitation, PC-SESSION session 5), so the name is what identifies it.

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
| Innovation | Shots 7, 10, 11, labelled "New idea 1, 2, 3 of 3": an agent that counts as its person, another agent asking Safi before paying, a ledger that freezes releases by itself; plus shot 9's payment-file gate on verified accounts |
| Presentation | One case from request to release, five moments, honest limits, 2:53 |

## Open items before recording (UNVERIFIED until checked on the site)

- **Rovo paraphrases.** Record what it actually says and caption that, never the other way round. Shots 7 and 10 are judged on behaviour: it refuses, and it starts with "DO_NOT_PAY (ACCOUNT_MISMATCH)".
- **Live intake.** A portal request was picked up and held in the same minute on the development app (B03, AP-1, 2026-11-15); that install and its data are gone. On production it is PC-SESSION P22 step 9; do it before recording shot 4.
- **The demo admin's 1 of 2** on a manual freeze was seen in session 2 (P06 PASS). On a drill freeze it needs the drill's rule change.
- **Payment runner** (shot 10): no agent other than Safi Analyst has called is-safe-to-pay yet (JUDGES.md, "A payment agent asks Safi first"). From version 4.14.0 (development) and 2.1.0 (production), its calls are ledgered as "an AI agent over MCP, for Eddy Hamez"; the shot may show that.
- **Tamper drill** (shot 11): not built; Eddy's go needed.
