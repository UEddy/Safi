# Marketplace listing: research for the bonus prize (2026-11-20)

Research only. Nothing was submitted, published or changed.

**Decision (Eddy, 2026-11-20): no Marketplace listing before judging ends.** Nothing is submitted and the developer space stays unpublished; revisit after judging.

Sources, read on 2026-11-20:
- [List a Forge app](https://developer.atlassian.com/platform/marketplace/listing-forge-apps/)
- [Create your app listing](https://developer.atlassian.com/platform/marketplace/creating-a-marketplace-listing/)
- [App approval guidelines](https://developer.atlassian.com/platform/marketplace/app-approval-guidelines/)
- [Publish a developer space](https://developer.atlassian.com/platform/forge/developer-space/publish-developer-space/)
- [Privacy and Security tab](https://developer.atlassian.com/platform/marketplace/security-privacy-tab/)
- [Upgrade and version cloud apps](https://developer.atlassian.com/platform/marketplace/upgrading-and-versioning-cloud-apps/)
- [Runs on Atlassian](https://developer.atlassian.com/platform/marketplace/runs-on-atlassian/)
- [Building your presence on Marketplace](https://developer.atlassian.com/platform/marketplace/building-your-presence-on-marketplace/) (dated 2020, still linked)

**Not read:**
- The Codegeist 2026 rules page refused automated access (HTTP 403). Everything about the bonus prize wording is **UNVERIFIED**.
- The partner due diligence page.
- The Marketplace Partner Agreement.

## What a free Forge app needs

1. **A published developer space ("Safi").** This creates the public partner profile. It needs:
   - an admin;
   - a billing account set up with billing consent;
   - a complete space profile;
   - acceptance of the Marketplace Partner Agreement.

   **"Published Developer Spaces cannot be unpublished."** This step is irreversible.
2. **A production deployment with sharing on.** Safi already has both (production 2.15.0).
3. **A partner verification ticket.** The guidelines list it as a prerequisite, but the pages read don't give the steps. One developer reports that verification alone took about a week (community post, UNVERIFIED).
4. **A privacy policy URL.** This is required. PRIVACY.md would need a public URL; whether the repository is public is UNVERIFIED.
5. **The Privacy and Security tab.** The pages conflict:
   - one says answering the questionnaire "is not mandatory";
   - the approval guidelines list it as a prerequisite that "could delay the app review".

   It covers:
   - storage, processing and logging outside Atlassian, and remote APIs (Safi's answer to all: none);
   - GDPR, CCPA and DPA;
   - a security contact;
   - a CAIQ Lite questionnaire;
   - justification for each scope;
   - retention after uninstall;
   - data residency (yes or no, with locations).
6. **The submission form** at marketplace.atlassian.com, ending with accepting the Marketplace Partner Agreement. The form also asks for each scope and why, and any remote hosts (Safi has none).
7. **At least one partner contact** registered in the Developer Community.

## Listing fields and assets

| Field | Limit | Safi |
|---|---|---|
| App name | 60 characters; must not contain "app", "Atlassian", "plugin", "beta" or "add-on" | "Safi: Payment Verification" (26) fits |
| Tagline | 130 characters | to write |
| Summary | 250 characters | to write |
| Description | 1,000 characters | to write |
| Highlights | 3 required. Each has a title (50 characters), a summary (220), a screenshot of 1840 x 900 px, a cropped screenshot of 580 x 330 px and a caption (220) | 3 captures needed (Claude in Chrome) |
| Logo | 144 x 144 px, PNG or JPG; Marketplace makes the icon from it | the brand mark exists in DESIGN.md; export needed |
| Banner | 1120 x 548 px | to make |
| Video | optional, a YouTube link | the Codegeist video |
| Documentation URL | optional for free apps | README |
| Release summary | 80 characters, required | to write |
| Partner profile | name 40 characters, description 750, logo 144 x 144 | to write |

The pages conflict on screenshots and logos. The approval guidelines call marketing assets "recommended but not required for free apps". The 2020 page says branding materials are required for free and paid apps. **Plan for the full set.**

## Effect on distribution, versions and scopes

- **The big risk:** "Once you've listed an app on the Marketplace, you won't be able to distribute the app via the developer console". The page then says to copy the code, make a new unlicensed app and share that.
  - **What this would mean:** if Safi's own app id were approved during judging, the install link judges use could stop being offered.
  - **Unclear:** whether existing installs made from the sharing link keep working isn't stated (UNVERIFIED).
- **Major versions:** a major version is triggered by added or changed scopes, or by moving from free to paid. Listing itself isn't said to need one. Nothing found needs a scope change, so the frozen scopes and the major-version rule wouldn't be broken (UNVERIFIED: not stated outright).
- **Production deploys:** Marketplace picks these up automatically "a few minutes" after each one.
- **"Can't install from production until approved":** this applies only to paid apps.

## Review time and the ticket

- **Review time:** the pages give three answers:
  - "we aim to provide a decision within one week";
  - "5 to 10 business days" for a review to start;
  - "10 to 15 business days" for approval.

  It's "common to experience a few rounds". From today (Nov 20), the Dec 22 deadline is about 21 business days away, so approval before the deadline is possible but not likely.
- **The ticket:** "The submitter on the marketplace will by default have access to the ticket". It is on Atlassian's service desk at ecosystem.atlassian.net. So a submitted, not-yet-approved app does have a review ticket the submitter can see. The ticket's link format is UNVERIFIED.

## Runs on Atlassian

This is a badge, applied automatically; partners don't apply, and it isn't a listing requirement. Every production deploy's output says Safi "is eligible for the Runs on Atlassian program".

## Codegeist bonus prize

Eddy's wording: "published or submitted for listing; give the listing or review ticket link". Search results name the prize "Best Marketplace Published App", $1,500. The rules page couldn't be read, so these are **UNVERIFIED**:
- whether a review ticket alone qualifies;
- whether the listed app must be the same app id as the entry.

## Eddy's hours (estimate)

| Step | Hours |
|---|---|
| Publish the developer space: billing account, profile, agreement | 1 |
| Partner verification ticket | 0.5, then about a week of waiting (anecdotal) |
| Listing text and partner profile (Claude can draft) | 1.5 |
| Assets: 3 highlights x 2 sizes, banner, logo (Claude in Chrome captures; Claude can resize) | 2 |
| Privacy and Security tab, privacy policy URL | 1.5 |
| Submission form | 1 |
| Review rounds | 1 to 3 |
| **Total** | **about 9 to 11 hours, over 2 to 4 weeks** |

## Recommendation: no, not on Safi's own app before judging ends

I recommend **not** listing Safi's own app before judging ends. Eddy decides.

- **It raises no rubric criterion.** RUBRIC.md scores implementation, design, impact, innovation and presentation; the bonus is outside them. CLAUDE.md says to spend time only where a criterion rises, and Presentation is still the lowest.
- **Two steps can't be undone:** publishing the developer space, and the legal agreement.
- **It could break the judges' install link.** Listing the judged app id can end developer-console distribution, which the judge path depends on.
- **Approval before Dec 22 is unlikely.**

If Eddy wants the prize anyway, the safer path is:
1. Read the Codegeist rules to confirm a review-ticket link counts and whether it must be the same app id.
2. Open a free "Question about Marketplace" ticket asking whether submitting (not approval) changes sharing for existing installs.
3. Only then decide whether to submit after the freeze (Dec 20), so nothing changes during the build.
