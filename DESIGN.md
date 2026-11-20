# Safi: Payment Verification

**Design standard.** Date: 2026-11-14. Companion to [SPEC.md](SPEC.md) (what the screens do) and [RUBRIC.md](RUBRIC.md) (how Design is judged). Read this before any UI task.

## 1. The bar

Safi must look like a product a top-tier investor would fund at a $20M round: calm, precise and trustworthy, in the way Ramp, Mercury, Vanta and Stripe feel. Never generic or templated. Never flashy inside Jira.

What that means in practice:
- **Calm:** one primary action per screen, generous spacing, no decoration that doesn't carry meaning. Red appears only when money is at risk.
- **Precise:** every number, date and person is exact and labelled. "On file 400 days", not "old contact". "Ngozi Adeyemi, 14 Nov 2026, 10:42", not "approved".
- **Trustworthy:** the screen always shows *why* a state is what it is, and who is accountable. Nothing happens without a visible record.
- **Native:** inside Jira, Safi looks like a first-party Atlassian feature that happens to be unusually well made.

## 2. Rules

1. **Inside Jira, native first.**
   - UI Kit surfaces use Atlassian UI Kit components only (`@forge/react`), styled with Atlassian Design System (ADS) tokens through `xcss` and component props.
   - Custom UI surfaces (none today; SPEC.md 6.5 keeps every surface on UI Kit) would use ADS tokens, support light and dark themes, and may use bundled libraries (for example React Bits or Magic UI components) only for subtle, purposeful motion such as a state change in the case timeline or the hold banner.
   - Nothing loads from outside: every font, icon and script is bundled. Any change that adds an asset is checked with `forge lint`, `forge deploy` and `forge eligibility` so it can't break Runs on Atlassian.
2. **Patterns to study, never copy.** Describe the pattern, never reproduce visuals, names, icons or copy (section 6).
3. **Every screen** has a single clear primary action; loading, empty and error states; readable money and status hierarchy; accessible contrast; keyboard support.
4. **Outside Jira** (landing page, video assets, Devpost visuals), richer motion is allowed with libraries like Magic UI, 21st.dev, React Bits or uiverse, always on Safi's brand (section 3). Check each library's licence before use.
5. **Brand first.** Palette, type, iconography and voice below are fixed before screens are built.

## 3. Brand

**Name and idea.** Safi is Swahili for "clean" (Eddy to confirm the brand story). The product promise is a clean record: every payee, every change, every person, accounted for.

### 3.1 Colour

Two layers. **Inside Jira** Safi uses ADS tokens only, so light and dark themes work automatically. **Outside Jira** the brand palette below is used directly. Contrast ratios are WCAG 2 values computed from the hex codes (all pass AA for normal text, 4.5:1).

| Role | Name | Hex | Use | Contrast |
|---|---|---|---|---|
| Text | Ink | `#0E1A24` | headings, body, wordmark | 16.3 on Paper |
| Secondary text | Slate | `#475563` | labels, metadata | 7.1 on Paper |
| Background | Paper | `#F7F6F2` | page background (warm, not white) | n/a |
| Surface | White | `#FFFFFF` | cards | n/a |
| Hairline | Line | `#E2E0D8` | dividers, table rules | decorative |
| Brand | Safi Teal | `#0B6B66` | primary buttons, links, the mark | 5.9 on Paper; white on it 6.4 |
| Verified | Ledger Green | `#11734F` | VERIFIED, RELEASED | 5.4 on Paper |
| Held | Hold Red | `#B42318` | HOLD, TAMPER, blocked lines | 6.1 on Paper |
| In progress | Signal Amber | `#8A5A00` | VERIFYING, cooling off | 5.5 on Paper |
| Dark background | Night | `#0B1218` | dark mode page | n/a |
| Dark surface | Night Surface | `#141E27` | dark mode cards | Paper text 15.6 |
| Dark text | Fog | `#C9D2DA` | dark mode body | 12.3 on Night |
| Dark brand | Teal Light | `#5FC4BC` | dark mode brand | 9.1 on Night |

**Inside Jira, state to token mapping** (UI Kit `Lozenge` appearances and ADS colour tokens):

| Safi state | Lozenge | Token family | Meaning |
|---|---|---|---|
| HOLD, HELD, TAMPER, BLOCKED | `removed` | `color.text.danger`, `color.background.danger` | money is stopped |
| VERIFYING, AWAITING APPROVAL, COOLING OFF | `inprogress` | `color.text.information`, `color.background.information` | people are working on it |
| VERIFIED, RELEASED, PASS | `success` | `color.text.success`, `color.background.success` | safe to pay |
| NEEDS TRIAGE, PENDING | `moved` | `color.text.warning` | needs a person, nothing is at risk |
| REJECTED, RETIRED | `default` | `color.text.subtle` | closed |

Rules: never use colour alone (every state has a word); never more than one red element above the fold unless several things are genuinely blocked; never use red for decoration.

### 3.2 Type

- **Inside Jira:** Atlassian's own type (UI Kit `Heading` sizes and `Text`). No custom fonts.
- **Outside Jira:** Inter for UI and headings, IBM Plex Mono for account fragments, hashes and ledger ids. Both are under the SIL Open Font License (Eddy to confirm before shipping the landing page). Self-host the font files; never load them from a font CDN.

| Step | Size / line height | Weight | Use |
|---|---|---|---|
| Display | 48 / 56 | 600 | landing hero only |
| H1 | 32 / 40 | 600 | page titles |
| H2 | 24 / 32 | 600 | section titles |
| H3 | 18 / 28 | 600 | card titles |
| Body | 15 / 24 | 400 | text |
| Small | 13 / 20 | 500 | labels, metadata |
| Mono | 13 / 20 | 500 | `****5555`, hashes, `#seq` |

Money and identifiers are always tabular (monospace digits) and right-aligned in tables.

### 3.3 The mark: the Clasp

Chosen by Eddy, 2026-11-15. Files in `assets/brand/`.

![The Clasp](assets/brand/safi-mark-512.png)

- **What it is:** two interlocking arcs joined by one diagonal bar. It reads as an S made of two halves held together: the payment is held until both sides check. The top arc and the bar are **Safi Teal** `#0B6B66`; the lower arc is **Ink** `#0E1A24`. Round line caps, stroke 12 on a 100 x 100 grid, no fill, no gradients, no 3D.
- **Variants:**

| Variant | File | Colours | Use |
|---|---|---|---|
| Light | `safi-mark.svg`, `safi-mark-512.png` | top arc and bar Teal `#0B6B66`, lower arc Ink `#0E1A24` | on Paper or White |
| Dark | `safi-mark-dark.svg`, `safi-mark-dark-512.png` | top arc and bar `#5FC4BC`, lower arc Fog `#C9D2DA` | on Night or Night Surface |
| Mono | `safi-mark-mono.svg` | all strokes Ink `#0E1A24` | one-colour print, stamps, fax-style documents |
| App icon | `safi-app-icon.svg`, PNG at 512, 256, 128, 64, 32 | Teal tile `#0B6B66` with corner radius 22, top arc and bar White, lower arc `#9FE0DA` | app listings, favicons, the video's corner badge |

- **Minimum size:** 16 px tall on screen. Below that, use the app icon, not the bare mark.
- **Clear space:** 25% of the mark's width on every side; nothing else enters it.
- **Don't:** recolour the halves, rotate it, separate the arcs, add effects, or set it inside text.

### 3.4 Iconography

- **Inside Jira:** Atlassian icons only (UI Kit `Icon`), at most one icon per row, always paired with a word.
- **Outside Jira:** one stroke icon set with a 1.5 px stroke and rounded joins (Lucide, ISC licence, self-hosted SVGs; Eddy to confirm). Four Safi glyphs drawn on the same grid: **hold** (a closed shackle), **verified record** (a page with a check), **callback** (a handset with an outgoing arrow), **ledger** (stacked lines with a chain link).
- **The mark:** see 3.3.

### 3.5 Tone of voice

Safi speaks like a careful controller who respects your time.

| Do | Don't |
|---|---|
| "Held. A bank change was requested for Acme Supplies." | "Uh oh! Something looks fishy!" |
| "Call the number that has been on file for 400 days." | "Please verify the vendor." |
| "Only the assigned verifier can see this number." | "Access denied." |
| "Nothing was changed. Try again." | "An error occurred." |
| "a Rovo agent using Safi's actions, for Ngozi Adeyemi" (records name how an agent reached Safi, and for whom) | "AI assistant" |

- Lead with the state, then the reason, then the next step.
- Name people and numbers. Never blame the user.
- Never say "AI-powered", "smart", "magic" or "seamless". The agent is a teammate with no authority, and Safi says so.
- No em dashes or en dashes in any copy (CLAUDE.md).

## 4. Screen standard

Every screen, inside or outside Jira:

| Requirement | How |
|---|---|
| One primary action | One `appearance="primary"` button per screen. Everything else is `default` or `subtle` |
| Loading | A `Spinner` plus a sentence saying what's loading; never a blank panel |
| Empty | UI Kit `EmptyState` with a header that states the situation and one action |
| Error | `SectionMessage appearance="error"` that says what happened, that nothing was changed, and what to do |
| Status hierarchy | State lozenge first, then the payee and amount, then the reason, then the people |
| Money | Masked account `****5555` in mono style, amounts with currency code, never a bare number |
| People | `User` component (avatar plus name) wherever a person is named; agents always show "(agent) for <person>" |
| Contrast | ADS tokens inside Jira; the palette above outside (all AA) |
| Keyboard | UI Kit components are keyboard reachable; no click-only custom elements; the primary action is reachable by Tab in reading order |

## 5. Screens

| Screen | Surface | Primary action | Empty state | Notes |
|---|---|---|---|---|
| Case panel | `jira:issuePanel`, UI Kit | depends on state: Assign verifier, Open callback screen, Approve | "No Safi case on this work item" with registry size | Progress tracker of the five steps, a "why held" line, people with roles, timeline with human vs agent badges |
| Payment-run check | same panel on a "Payment run" work item | Check this run | "No payment file attached" | Line table: payee, amount, account mask, result; blocked lines first |
| Callback screen | `jira:globalPage` tab "My callbacks" | Record outcome | "No callbacks assigned to you" | Script steps; only on-file contacts; reveal button per contact; ledger notice before reveal |
| Vendor registry | `jira:globalPage` tab "Registry" | none (read-only today) | "No vendors yet" plus Load demo data for admins | Status, verified account mask and age, contacts with on-file age |
| Self-test | `jira:adminPage`, UI Kit | Run self-test | n/a | Check list with pass or fail and evidence |

## 6. Patterns studied (described, never copied)

Mobbin was not opened in this session; the descriptions below are general product knowledge of how these categories of screens tend to work, written as patterns (UNVERIFIED against Mobbin).

- **Approval flows (Ramp, Brex style):** a request card that leads with amount and payee, the policy reason it needs approval, the approver chain as a short ordered list with each person's state, and one primary decision. Safi uses the ordered chain for requester, verifier, approver 1, approver 2, with the current step highlighted.
- **Verification steps (Stripe, Mercury onboarding style):** a vertical or horizontal step list where completed steps collapse to a single line with a check, and the active step expands with exactly what to do next. Safi uses UI Kit `ProgressTracker` for Requested, Held, Called back, Approved x2, Released.
- **Audit trails (Vanta, Stripe event logs style):** reverse-chronological rows with actor, verb, object and time, filterable, and each row openable for detail. Machine and human actors are visibly different. Safi shows a kind badge on every row (Person, Agent for person, Safi) and the hash-chain status at the top.
- **Security alerts (Mercury, Stripe Radar style):** a banner that names the specific risk in one sentence, the money at stake, and one action; never a wall of red. Safi's hold banner says what is held, why, and who acts next.

## 7. Motion

- **Inside Jira (UI Kit):** no custom motion; UI Kit components animate as Atlassian designs them.
- **Custom UI (if ever used):** at most 150 to 250 ms ease-out for state changes (a timeline row arriving, a hold banner appearing), honour `prefers-reduced-motion`, and nothing loops.
- **Outside Jira:** richer motion for the landing page and video (a ledger chain drawing itself, a held payment line resolving), still under 600 ms per element, on brand colours only.

## 8. What counts as generic (avoid)

- Default text dumps: state written as `HELD` in a sentence instead of a lozenge.
- Rows of identical buttons with no primary.
- Raw ids (`case_id` UUIDs, accountIds) shown to people.
- ISO timestamps like `2026-11-14 10:42` in body text; use "14 Nov 2026, 10:42".
- Stock gradients, glassmorphism, emoji as icons, "AI" sparkles.
- Empty panels with no next step.

## 9. Design review step (required in every UI task report)

1. **Screens changed:** list each one.
2. **Against this document:** for each screen, check sections 3 to 5: one primary action, loading, empty and error states, status hierarchy, money format, people with roles, tokens or palette, keyboard, voice.
3. **Still generic:** name what still looks templated, and what it would take to fix.
4. **Evidence:** a screenshot or the browser check in `app/README.md` that shows it.
